/** Continuous casting, crystals, ribbon and the fluidity spiral of the gallery in 3D (px of the drawings). */
import { BACK, carve, turned } from '../../core/carve3d';
import { arcPts, clipBelow, type Pt } from '../../core/geometry2d';
import { band, kit3d, type Kit } from '../../core/kit3d';
import { loopBody } from '../../core/machine3d';
import { clamp, lerp, linspace } from '../../core/numeric';
import { Q, cone, coil, pipe, ringZ, spoke, strip3d } from '../../core/parts3d';
import { V, behind, label, quad, slab, turnAt, type Body } from '../../core/pieces3d';
import { mergeMeshes, rotateMesh, translateMesh, type SolidOptions, type SolidPart, type TriangleMesh } from '../../core/solid3d';
import { DEG, P, TAU, along, hash, mod, partial, pathLen } from '../../core/tech';
import { czochralskiFrame, fluiditySpiralFrame, meltSpinningFrame, singleCrystalFrame, smooth, stripCastingFrame } from './frames';
import { GLASS, ladle3d, stream3d } from './metal3d';

// ───────────────────────────── twin-belt strip casting ─────────────────────────────

export function stripCastingBody(p: number, o: SolidOptions): Body {
  const { x0, x1, t, R, tilt, c0, travel, sump, yc, liquid } = stripCastingFrame(p);
  const k = kit3d(1, 440, 170, o.cutaway);
  const [Z, END, FLOOR] = [56, 776, 322];
  const zf = o.cutaway ? 0 : Z;
  const pivot = k.at(c0.x, c0.y);
  const lean = (m: TriangleMesh) => rotateMesh(m, 'z', -tilt * DEG, pivot);
  /** Place of a point of the inclined machine. */
  const tl = (x: number, y: number) => P(c0.x + (x - c0.x) * Math.cos(tilt * DEG) - (y - c0.y) * Math.sin(tilt * DEG), c0.y + (x - c0.x) * Math.sin(tilt * DEG) + (y - c0.y) * Math.cos(tilt * DEG));
  const yB = (s: 1 | -1) => yc - s * (t / 2 + 3);
  const yC = (s: 1 | -1) => yB(s) - s * R;
  const loop = (s: 1 | -1, r: number) => [P(x0, yC(s) + s * r), P(x1, yC(s) + s * r), ...arcPts(x1, yC(s), r, (s * Math.PI) / 2, (-s * Math.PI) / 2, 18).slice(1), P(x0, yC(s) - s * r), ...arcPts(x0, yC(s), r, (-s * Math.PI) / 2, (-s * 3 * Math.PI) / 2, 18).slice(1)];
  const both = [1, -1] as const;
  const seams = both.flatMap((s) => {
    const path = loop(s, R + 2.8);
    const len = pathLen(path);
    return Array.from({ length: 14 }, (_, i) => { const a = along(path, mod(travel + (i * len) / 14, len)); return strip3d(k, [P(a.p.x - a.t.x * 1.1, a.p.y - a.t.y * 1.1), P(a.p.x + a.t.x * 1.1, a.p.y + a.t.y * 1.1)], 0.6, -Z, zf); });
  });
  const pulleys = both.flatMap((s) => [x0, x1].map((x) => ({ c: P(x, yC(s)), r: R, deg: (-s * travel) / R / DEG })));
  const pinch = both.map((s) => ({ c: P(598, yc - s * (t / 2 + 26)), r: 26, deg: ((-s * travel) / 26) / DEG }));
  const table = [672, 716, 760].map((x) => ({ c: P(x, yc + t / 2 + 9), r: 9, deg: (travel / 9) / DEG }));
  const roll = (q: { c: Pt; r: number }) => ringZ(k, q.c, 0, q.r, -Z, zf, { seg: 56 });
  const neck = (q: { c: Pt; r: number }) => ringZ(k, q.c, 0, q.r * 0.28, -Z - 26, zf + 5, { seg: 24 });
  const all = [...pulleys, ...pinch, ...table];
  const legs = (x: number, y: number, w = 14) => { const q = tl(x, y); return slab(k, q.x - w / 2, q.y, q.x + w / 2, FLOOR, -Z - 24, -Z - 12); };
  const jets = both.flatMap((s) => Array.from({ length: 11 }, (_, i) => x0 + 18 + i * 22).flatMap((x) => (o.cutaway ? [-44, -26, -8] : [-44, -22, 0, 22, 44]).map((z) => cone(k, Q(x, yB(s) - s * 18, z), Q(x, yB(s) - s * 1, z), 1.6, 3.6, 10))));
  const tundish = [P(96, 84), P(106, 166), P(206, 162), P(218, yc + 6), P(218, yc - 6), P(184, 142), P(176, 84)];
  const bath = [P(105, 84), P(113, 156), P(192, 153.4), P(219, yc + 3.6), P(219, yc - 3.6), P(178, 149), P(168, 84)];
  const pool = [P(107, 100), P(113, 155.6), P(192, 153), P(220, yc + 3.4), P(220, yc - 3.4), P(178, 149), P(170.3, 100)];
  const face = (z0: number, z1: number) => k.plate(tundish, z0, z1);
  return {
    name: 'twin-belt strip casting',
    parts: [
      { id: 'strip', role: 'work', mesh: lean(slab(k, x0, yc - t / 2, END, yc + t / 2, -Z + 4, o.cutaway ? 0 : Z - 4)) },
      ...(o.cutaway ? [{ id: 'sump', role: 'melt' as const, edges: false, mesh: lean(k.plate(liquid, 0, 0.5)) }] : []),
      { id: 'belts', role: 'die2', mesh: lean(mergeMeshes(both.map((s) => carve(k, [loop(s, R + 2.6)], [loop(s, R)], -Z, zf)))), edges: false },
      { id: 'seams', role: 'insert', mesh: lean(mergeMeshes(seams)), edges: false },
      { id: 'pulleys', role: 'ram', mesh: lean(mergeMeshes(pulleys.map(roll))) },
      { id: 'pinch-rolls', role: 'tool', mesh: lean(mergeMeshes(pinch.map(roll))) },
      { id: 'table-rolls', role: 'ram', mesh: lean(mergeMeshes(table.map(roll))) },
      { id: 'necks', role: 'frame', mesh: lean(mergeMeshes(all.map(neck))) },
      { id: 'marks', role: 'insert', edges: false, mesh: lean(mergeMeshes(all.map((q) => spoke(k, q.c, q.r * 0.42, q.r * 0.86, q.deg, Math.max(1.6, q.r * 0.12), zf, zf + 0.7)))) },
      { id: 'water-pipes', role: 'frame', mesh: lean(mergeMeshes(both.map((s) => slab(k, x0 + 8, s > 0 ? yB(s) - 27 : yB(s) + 18, x1 - 8, s > 0 ? yB(s) - 18 : yB(s) + 27, -50, o.cutaway ? 0 : 50)))) },
      { id: 'water', role: 'fluid', edges: false, opacity: 0.7, mesh: lean(mergeMeshes(jets)) },
      { id: 'tundish', role: 'ceramic', mesh: lean(mergeMeshes([carve(k, [tundish], [bath], -Z + 6, o.cutaway ? 0 : Z - 6), face(-Z, -Z + 6), ...(o.cutaway ? [] : [face(Z - 6, Z)])])) },
      { id: 'tundish-melt', role: 'melt', edges: false, mesh: lean(carve(k, [pool], [], -Z + 6.2, o.cutaway ? -BACK : Z - 6.2)) },
      { id: 'stand', role: 'frame', mesh: mergeMeshes([
        lean(slab(k, x0 - 20, yC(1) - 14, x1 + 20, yC(1) + 14, -Z - 24, -Z - 12)), lean(slab(k, x0 - 20, yC(-1) - 14, x1 + 20, yC(-1) + 14, -Z - 24, -Z - 12)),
        lean(slab(k, 584, yc - 54, 612, yc + 54, -Z - 24, -Z - 12)), lean(slab(k, 660, yc + 12, 772, yc + 26, -Z - 24, -Z - 12)),
        ...[x0, x1].flatMap((x) => { const q = tl(x, yC(1)); return [slab(k, q.x - 8, q.y, q.x + 8, FLOOR, -Z - 24, -Z - 12)]; }), legs(598, yc + 40, 20), legs(690, yc + 20), legs(756, yc + 20),
        slab(k, 104, 164, 122, FLOOR, -Z + 4, -Z + 18), slab(k, 176, 162, 194, FLOOR, -Z + 4, -Z + 18), ...(o.cutaway ? [] : [slab(k, 104, 164, 122, FLOOR, Z - 18, Z - 4), slab(k, 176, 162, 194, FLOOR, Z - 18, Z - 4)]),
        slab(k, 84, FLOOR, END + 6, FLOOR + 8, -Z - 34, Z + 14),
      ]) },
    ],
    vectors: [{ from: k.at(tl(680, 116).x, tl(680, 116).y, zf), to: k.at(tl(740, 116).x, tl(740, 116).y, zf), kind: 'velocity', label: 'v_c' }],
    labels: [
      label(k.at(100, 116, zf), 'Tundish'),
      label(k.at(tl(330, yC(1) - R - 2).x, tl(330, yC(1) - R - 2).y, zf), 'Water-cooled steel belts'),
      ...(o.cutaway ? [label(k.at(tl(x0 + sump * 0.55, yc).x, tl(x0 + sump * 0.55, yc).y, 0), 'Liquid sump')] : []),
      label(k.at(tl(598, yc - 40).x, tl(598, yc - 40).y, zf), 'Pinch rolls'),
      label(k.at(tl(540, yc).x, tl(540, yc).y, zf), 'Solid strip'),
    ],
    viewDir: V(0.18, 0.32, 0.93),
  };
}

// ───────────────────────────── single-crystal blade ─────────────────────────────

/** Look of the grains: the metal with a slight tint of its own. The first one grows on into the blade. */
const GRAINS: Pick<SolidPart, 'role' | 'tint'>[] = [{ role: 'work' }, { role: 'work', tint: ['brass', 0.62] }, { role: 'work', tint: ['copper', 0.55] }, { role: 'work', tint: ['die', 0.8] }, { role: 'work', tint: ['chip', 0.8] }];
type Loop = { x: number; z: number }[];
const N = 48;
const turn = (j: number) => (j * TAU) / N;
const disc = (r: number): Loop => Array.from({ length: N }, (_, j) => ({ x: r * Math.cos(turn(j)), z: r * Math.sin(turn(j)) }));
const block = (a: number, b: number): Loop => Array.from({ length: N }, (_, j) => { const [c, s] = [Math.cos(turn(j)), Math.sin(turn(j))]; const m = Math.min(a / Math.max(1e-6, Math.abs(c)), b / Math.max(1e-6, Math.abs(s))); return { x: m * c, z: m * s }; });
/** Cambered blade section between two x, turned by `tw` (rad) about its middle. */
const foil = (a: number, b: number, t: number, tw: number): Loop => Array.from({ length: N }, (_, j) => {
  const [c, s] = [Math.cos(turn(j)), Math.sin(turn(j))];
  const [x, z] = [((b - a) / 2) * c, t * s * (1 - 0.5 * c) + 4.5 * s * s - 2.2];
  return { x: (a + b) / 2 + x * Math.cos(tw) - z * Math.sin(tw), z: x * Math.sin(tw) + z * Math.cos(tw) };
});
const mix = (a: Loop, b: Loop, u: number): Loop => a.map((q, j) => ({ x: lerp(q.x, b[j].x, u), z: lerp(q.z, b[j].z, u) }));
type Key = [h: number, loop: Loop];
const sectionAt = (keys: readonly Key[], h: number): Loop => {
  const i = clamp(keys.findIndex((q) => q[0] >= h), 1, keys.length - 1);
  return mix(keys[i - 1][1], keys[i][1], clamp((h - keys[i - 1][0]) / (keys[i][0] - keys[i - 1][0]), 0, 1));
};
/** Upright body through the sections between two heights. */
const loft = (keys: readonly Key[], h0: number, h1: number, at: (x: number, h: number, z: number) => ReturnType<Kit['at']>): TriangleMesh => {
  if (h1 - h0 < 0.05) return mergeMeshes([]);
  const hs = [h0, ...keys.map((q) => q[0]), ...linspace(h0, h1, 9), h1].filter((h) => h >= h0 && h <= h1).sort((a, b) => a - b).filter((h, i, v) => i === 0 || h - v[i - 1] > 0.02);
  return loopBody(hs.map((h) => sectionAt(keys, h).map((q) => at(q.x, h, q.z))));
};
const STARTER: Key[] = [[0, disc(26)], [26, disc(26)], [32, disc(4.6)]];
const BLADE: Key[] = [[56, disc(4.6)], [64, block(24, 14)], [78, block(24, 14)], [82, foil(-14, 13, 4.6, 0)], [110, foil(-12, 14, 3.8, 0.12)], [142, foil(-9, 16, 3, 0.26)]];
/** Grain selector: a helix of two turns. */
const HELIX = linspace(32, 56, 97).map((h) => { const e = 9 * smooth(clamp(Math.min((h - 32) / 5, (56 - h) / 5), 0, 1)); const a = (TAU * (h - 38)) / 12; return { h, x: e * Math.cos(a), z: e * Math.sin(a) }; });

/** Places of the finished blades (closer to the furnace than on the sheet). */
const SHELF = [500, 570, 640];
/** Three finished blades with their grains: small ones, columns, a single crystal. */
let structures: TriangleMesh[] | undefined;
function bladeStructures(k: Kit): TriangleMesh[] {
  if (structures) return structures;
  const out: TriangleMesh[][] = GRAINS.map(() => []);
  const keys: Key[] = [[0, block(22, 14)], [22, block(22, 14)], [26, foil(-13, 12, 5, 0)], [70, foil(-12, 13, 4.2, 0.1)], [130, foil(-12, 14, 3.2, 0.24)]];
  const seeds = Array.from({ length: 90 }, (_, i) => ({ x: lerp(-24, 24, hash(i, 1)), h: lerp(0, 130, hash(i, 2)), z: lerp(-15, 15, hash(i, 3)), g: i % GRAINS.length }));
  const near = (x: number, h: number, z: number) => seeds.reduce((m, q) => { const d = Math.hypot(q.x - x, q.h - h, q.z - z); return d < m.d ? { d, g: q.g } : m; }, { d: Infinity, g: 0 }).g;
  const hs = [...linspace(0, 22, 9), 22.01, ...linspace(26, 130, 40)];
  const S = 2;
  SHELF.forEach((xc, kind) => {
    const rows = hs.map((h) => { const l = sectionAt(keys, h); return Array.from({ length: N * S }, (_, j) => { const [a, b] = [l[Math.floor(j / S)], l[(Math.floor(j / S) + 1) % N]]; const u = (j % S) / S; return { x: lerp(a.x, b.x, u), z: lerp(a.z, b.z, u) }; }); });
    const mesh = loopBody(rows.map((r, i) => r.map((q) => k.at(xc + q.x, 222 - hs[i], q.z))));
    if (kind === 2) { out[0].push(mesh); return; }
    const [pos, nrm, idx] = [mesh.positions, mesh.normals, mesh.indices];
    const own = GRAINS.map(() => [] as number[]);
    for (let t = 0; t < idx.length; t += 3) {
      const m = [0, 1, 2].map((a) => (pos[3 * idx[t] + a] + pos[3 * idx[t + 1] + a] + pos[3 * idx[t + 2] + a]) / 3);
      const [x, h, z] = [m[0] - k.X(xc), m[1] - k.Y(222), m[2]];
      own[kind === 0 ? near(x, h, z) : mod(Math.floor((x + 40) / 6.2) + (z > 0 ? 0 : 2), GRAINS.length)].push(t);
    }
    // every patch is a thin layer: its inner side is the same patch, moved inwards
    own.forEach((list, g) => {
      const n = list.length * 3;
      const [P0, N0, I] = [new Float32Array(6 * n), new Float32Array(6 * n), new Uint32Array(2 * n)];
      list.forEach((t, q) => {
        const f = [0, 1, 2].map((a) => (nrm[3 * idx[t] + a] + nrm[3 * idx[t + 1] + a] + nrm[3 * idx[t + 2] + a]) / 3);
        for (let c = 0; c < 3; c++) {
          const v = 3 * q + c;
          for (let a = 0; a < 3; a++) {
            const [w, m] = [pos[3 * idx[t + c] + a], nrm[3 * idx[t + c] + a]];
            P0[3 * v + a] = w; N0[3 * v + a] = m;
            P0[3 * (n + v) + a] = w - 0.8 * f[a]; N0[3 * (n + v) + a] = -m;
          }
          I[v] = v;
          I[n + v] = n + 3 * q + [0, 2, 1][c];
        }
      });
      out[g].push({ positions: P0, normals: N0, indices: I });
    });
  });
  return (structures = out.map((m) => mergeMeshes(m)));
}

export function singleCrystalBody(p: number, o: SolidOptions): Body {
  const { cx, yF, H, yb, z, solidH } = singleCrystalFrame(p);
  const k = kit3d(1, 400, 180, o.cutaway);
  const w = kit3d(1, 400, 180, false);
  const FLOOR = 376;
  const at = (x: number, h: number, zz: number) => k.at(cx + x, z(h), zz);
  // starter block: grains side by side, the ones near the axis survive
  const n = 7;
  const xsG = Array.from({ length: n + 1 }, (_, i) => -26 + (52 * i) / n);
  const column = (i: number, h1: number) => {
    const u = h1 / 26;
    const wide = (x: number, s: number) => lerp(x, clamp(x * 0.75 + s * (i === 3 ? 8 : 0), -26, 26), u);
    const plan = (a: number, b: number) => {
      const xs = linspace(a, b, 7);
      const d = (x: number) => Math.sqrt(Math.max(0.01, 26 * 26 - x * x));
      return [...xs.map((x) => ({ x, z: d(x) })), ...[...xs].reverse().map((x) => ({ x, z: -d(x) }))];
    };
    // outer grains keep the wall, the survivor takes the room between its neighbours
    const [a0, b0] = [xsG[i], xsG[i + 1]];
    const [a1, b1] = [i === 0 ? -26 : i === 3 ? wide(a0, -1) : i < 3 ? wide(a0, 0) : i === 4 ? wide(xsG[4], 1) : wide(a0, 0), i === n - 1 ? 26 : i === 3 ? wide(b0, 1) : i > 3 ? wide(b0, 0) : i === 2 ? wide(xsG[3], -1) : wide(b0, 0)];
    return loopBody([plan(a0, b0).map((q) => at(q.x, 0, q.z)), plan(Math.min(a1, b1 - 0.05), b1).map((q) => at(q.x, h1, q.z))], true);
  };
  const helix = (h0: number, h1: number) => { const l = HELIX.filter((q) => q.h >= h0 && q.h <= h1); return l.length > 1 ? pipe(k, l.map((q) => Q(cx + q.x, z(q.h), q.z)), 4.1, 16) : mergeMeshes([]); };
  const crystal = mergeMeshes([loft(STARTER, 26, clamp(solidH, 26, 32), at), helix(32, solidH), loft(BLADE, 56, clamp(solidH, 56, H), at)]);
  const liquid = mergeMeshes([loft(STARTER, clamp(solidH, 0, 32), 32, at), helix(Math.max(32, solidH - 0.25), 56), loft(BLADE, clamp(solidH, 56, H), H, at)]);
  const shell = [P(0, 0), P(36, 0), P(36, 28), P(22, 34), P(22, 58), P(33, 62), P(33, 80), P(26, 86), P(24, H + 6), P(0, H + 6)].map((q) => P(q.x, z(q.y)));
  const extra = bladeStructures(w);
  const grains = GRAINS.map((g, i): SolidPart => ({ id: `grain-${i + 1}`, ...g, edges: false, mesh: mergeMeshes([extra[i], ...(solidH > 1 ? Array.from({ length: n }, (_, q) => q).filter((q) => (q === 3 ? 0 : 1 + (q % 4)) === i).map((q) => column(q, Math.min(26, solidH))) : []), ...(i === 0 ? [crystal] : [])]) }));
  const round = (a: Pt, r: number) => arcPts(a.x, a.y, r, 0, TAU, 14).slice(0, -1);
  const posts = (o.cutaway ? [200, 270, 340] : [20, 90, 160, 200, 270, 340]).map((a) => turnAt(w, cx + 100 * Math.cos(a * DEG), 100 * Math.sin(a * DEG), quad(0, yF + 4, 5, FLOOR), true, 16));
  return {
    name: 'single-crystal blade casting',
    parts: [
      { id: 'furnace', role: 'ceramic', mesh: turned(k, cx, [quad(82, 20, 108, yF - 6), quad(0, 8, 108, 20)]), ...(o.cutaway ? {} : { opacity: GLASS }) },
      { id: 'heaters', role: 'hot', edges: false, mesh: turned(k, cx, Array.from({ length: 7 }, (_, i) => round(P(72, 34 + i * 18), 5))) },
      { id: 'baffle', role: 'fiber', mesh: turned(k, cx, [quad(42, yF - 6, 108, yF + 4)]), ...(o.cutaway ? {} : { opacity: 0.5 }) },
      { id: 'shell', role: 'ceramic', mesh: turned(k, cx, [shell]), ...(o.cutaway ? {} : { opacity: 0.3 }) },
      ...(solidH < H ? [{ id: 'melt', role: 'melt' as const, edges: false, mesh: liquid }] : []),
      ...grains,
      { id: 'chill', role: 'copper', mesh: turned(k, cx, [quad(0, yb, 52, yb + 15)]) },
      { id: 'water', role: 'fluid', opacity: 0.9, edges: false, mesh: translateMesh(turned(k, cx, [round(P(14, yb + 7.5), 3.2), round(P(36, yb + 7.5), 3.2)]), 0, 0, o.cutaway ? 0.6 : 0) },
      { id: 'ram', role: 'ram', mesh: w.rod('y', yb + 15, FLOOR - 10, 9, { x: cx }) },
      { id: 'guide', role: 'frame', mesh: mergeMeshes([turnAt(w, cx, 0, quad(9.4, FLOOR - 40, 24, FLOOR), true), ...posts, slab(w, cx - 130, FLOOR, 690, FLOOR + 8, -112, 112)]) },
      { id: 'shelf', role: 'frame', mesh: mergeMeshes([slab(w, 464, 222, 676, 232, -34, 34), ...[474, 656].flatMap((x) => [-28, 18].map((zz) => slab(w, x, 232, x + 10, FLOOR, zz, zz + 10)))]) },
    ],
    vectors: [{ from: k.at(cx - 76, yF + 26, 0), to: k.at(cx - 76, yF + 74, 0), kind: 'velocity', label: 'withdrawal 2–5 mm/min' }],
    labels: [
      label(k.at(cx - 72, 52, 0), 'Heater'),
      label(k.at(cx + 48, yF - 1, 0), 'Solidification front'),
      label(k.at(cx + 44, yb + 8, o.cutaway ? 0 : 20), 'Water-cooled chill'),
      label(k.at(SHELF[0], 110, 5), 'Equiaxed'),
      label(k.at(SHELF[1], 104, 5), 'Columnar'),
      label(k.at(SHELF[2], 98, 5), 'Single crystal'),
    ],
    viewDir: V(0.12, 0.26, 0.95),
  };
}

// ───────────────────────────── Czochralski ─────────────────────────────

export function czochralskiBody(p: number, o: SolidOptions): Body {
  const { cx, Rc, yb, L, rB, rOf, lvl, ls, yOf, rN, ySeed, rot, inn } = czochralskiFrame(p);
  const k = kit3d(1, cx, 150, o.cutaway);
  const w = kit3d(1, cx, 150, false);
  const [TOP, FLOOR] = [-66, 336];
  const right = (pts: readonly Pt[]) => pts.filter((q) => q.x > cx).map((q) => P(q.x - cx, q.y)).sort((a, b) => b.y - a.y || a.x - b.x);
  const bowl = right(inn); // from the bottom up
  const melt = clipBelow([P(0, bowl[0].y), ...bowl, P(0, bowl[bowl.length - 1].y)], lvl);
  const suscept = [P(0, yb + 8), P(Rc - 22, yb + 8), P(Rc + 10, yb - 24), P(Rc + 10, 112), P(Rc, 112), P(Rc, yb - 28), P(Rc - 30, yb), P(0, yb)];
  const quartz = [P(0, yb), P(Rc - 30, yb), P(Rc, yb - 28), P(Rc, 112), P(Rc - 8, 112), ...[...bowl].reverse(), P(0, bowl[0].y)];
  const boule = [P(0, yOf(0)), ...(L > 0.5 ? ls.map((l) => P(rOf(l), yOf(l))) : []), P(0, lvl)];
  const ridges = L > 56 ? Array.from({ length: 4 }, (_, i) => rot * 1.2 + (i * TAU) / 4).map((a) => pipe(w, [Q(cx + rB * Math.cos(a), yOf(54), rB * Math.sin(a)), Q(cx + rB * Math.cos(a), lvl - 0.6, rB * Math.sin(a))], 1.5, 8)) : [];
  const seedTurn = (m: TriangleMesh) => rotateMesh(m, 'y', -rot * 1.2, k.at(cx, 0));
  return {
    name: 'Czochralski crystal pulling',
    parts: [
      { id: 'susceptor', role: 'rubber', mesh: turned(k, cx, [suscept]), ...(o.cutaway ? {} : { opacity: 0.3 }) },
      { id: 'crucible', role: 'ceramic', mesh: turned(k, cx, [quartz]), ...(o.cutaway ? {} : { opacity: 0.3 }) },
      { id: 'melt', role: 'melt', edges: false, mesh: turned(k, cx, [melt], [], { back: BACK }) },
      ...(L > 0.5 ? [
        { id: 'meniscus', role: 'melt' as const, edges: false, mesh: turned(k, cx, [[P(0, lvl + 0.6), P(rN + 11, lvl + 0.6), P(rN + 5, lvl - 1.2), P(rN + 0.4, lvl - 4.6), P(0, lvl - 4.6)]], [], { back: BACK }) },
        { id: 'boule', role: 'fresh' as const, mesh: mergeMeshes([turned(w, cx, [boule], [], { seg: 84 }), ...ridges]), edges: false },
      ] : []),
      { id: 'seed', role: 'fresh', mesh: seedTurn(slab(w, cx - 6, ySeed - 20, cx + 6, ySeed + 2, -6, 6)) },
      { id: 'chuck', role: 'ram', mesh: mergeMeshes([w.rod('y', ySeed - 44, ySeed - 16, 10, { x: cx }), w.rod('y', TOP + 14, ySeed - 40, 4, { x: cx }), seedTurn(mergeMeshes([0, 1].map((i) => rotateMesh(slab(w, cx - 13, ySeed - 38, cx + 13, ySeed - 30, -3, 3), 'y', (i * Math.PI) / 2, k.at(cx, 0)))))]) },
      { id: 'heater', role: 'hot', edges: false, mesh: turned(k, cx, [quad(Rc + 19, 122, Rc + 33, 270)]), ...(o.cutaway ? {} : { opacity: 0.4 }) },
      { id: 'shaft', role: 'ram', mesh: w.rod('y', yb + 8, FLOOR, 13, { x: cx }) },
      { id: 'heater-feet', role: 'frame', mesh: mergeMeshes((o.cutaway ? [200, 270, 340] : [20, 90, 160, 200, 270, 340]).map((a) => turnAt(w, cx + (Rc + 26) * Math.cos(a * DEG), (Rc + 26) * Math.sin(a * DEG), quad(0, 270, 5, FLOOR), true, 16))) },
      { id: 'frame', role: 'frame', mesh: mergeMeshes([slab(w, cx - 170, FLOOR, cx + 170, FLOOR + 10, -196, o.cutaway ? 30 : 150), slab(w, cx - 20, TOP, cx + 20, FLOOR, -190, -164), slab(w, cx - 20, TOP, cx + 20, TOP + 14, -164, 18), turnAt(w, cx, 0, quad(4.4, TOP + 14, 15, TOP + 24), true)]) },
    ],
    vectors: [
      { from: k.at(cx + 74, 56, 0), to: k.at(cx + 74, 8, 0), kind: 'velocity', label: 'pull 10 µm/s' },
    ],
    labels: [
      label(k.at(cx - 5, ySeed - 8, 6), 'Seed crystal'),
      ...(L > 60 ? [label(k.at(cx - 30, lvl - 34, 40), 'Single-crystal boule')] : []),
      label(k.at(cx + 78, 246, o.cutaway ? 0 : 40), 'Molten silicon, 1414 °C'),
      label(k.at(cx + Rc + 26, 210, o.cutaway ? 0 : 10), 'Graphite heater'),
      label(k.at(cx - Rc + 4, 200, 0), 'Quartz crucible'),
    ],
    viewDir: V(0.12, 0.36, 0.92),
  };
}

// ───────────────────────────── melt spinning ─────────────────────────────

export function meltSpinningBody(p: number, o: SolidOptions): Body {
  const { c, R, turns, hit, lvl, free, onWheel, dx, surf, shellAt, xs } = meltSpinningFrame(p);
  const k = kit3d(1, 420, 180, o.cutaway);
  const w = kit3d(1, 420, 180, false);
  const [Z, FLOOR] = [20, 332];
  const outer = [P(0, 14), P(19, 14), P(19, 72), P(4, 84), P(4, 90), P(0, 90)];
  const inner = [P(0, 8), P(14, 8), P(14, 70), P(1.6, 81), P(1.6, 92), P(0, 92)];
  // the ribbon falls into a bin
  const path: Pt[] = [...onWheel];
  for (const q of free.slice(1)) { const a = path[path.length - 1]; if (q.y < 306) { path.push(q); continue; } const t = clamp((306 - a.y) / (q.y - a.y), 0, 1); path.push(P(lerp(a.x, q.x, t), 306)); break; }
  const end = path[path.length - 1];
  const smoothPath = path.filter((q, i) => i === 0 || Math.hypot(q.x - path[i - 1].x, q.y - path[i - 1].y) > 0.5);
  // enlarged block of the wheel under the puddle
  const [dl, dr, D] = [dx - 72, dx + 72, 30];
  const drift = mod(p * 1600, 24);
  const layer = [...xs.filter((x) => x <= dr).map((x) => P(x, surf - shellAt(x))), P(dr, surf - shellAt(dr)), P(dr, surf), P(dx - 34, surf)];
  const puddle = [P(dx - 34, surf), P(dx - 32, surf - 12), P(dx - 26, surf - 22), P(dx - 15, surf - 30), P(dx - 7, surf - 37), P(dx - 6, surf - 74), P(dx + 6, surf - 74), P(dx + 7, surf - 37), P(dx + 13, surf - 28), P(dx + 22, surf - 21), P(dx + 32, surf - 15.5), P(dx + 40, surf - 13), P(dx + 38, surf)];
  const zd = o.cutaway ? 0 : D;
  const ring = coil(k, hit.x, 18, 74, 27, 6, 3.4);
  return {
    name: 'melt spinning',
    parts: [
      { id: 'wheel', role: 'copper', mesh: ringZ(w, c, 26, R, -Z, Z, { seg: 120 }) },
      { id: 'wheel-marks', role: 'insert', edges: false, mesh: mergeMeshes(Array.from({ length: 8 }, (_, i) => spoke(w, c, 66, 94, turns * 360 + i * 45, 4, Z, Z + 0.8))) },
      { id: 'axle', role: 'ram', mesh: ringZ(w, c, 0, 26, -Z - 44, Z + 10, { seg: 48 }) },
      { id: 'cooling', role: 'fluid', opacity: 0.9, edges: false, mesh: mergeMeshes([ringZ(w, c, 0, 9, Z + 10, Z + 12, { seg: 32 }), ringZ(w, c, 56, 62, Z, Z + 0.6, { seg: 64 })]) },
      { id: 'stand', role: 'frame', mesh: mergeMeshes([w.plate([P(c.x - 34, c.y - 34), P(c.x + 34, c.y - 34), P(c.x + 60, FLOOR), P(c.x - 60, FLOOR)], -Z - 40, -Z - 24), slab(w, c.x - 130, FLOOR, dr + 26, FLOOR + 10, -Z - 60, Z + 50), slab(w, hit.x - 60, 24, hit.x - 34, 34, -Z - 34, 4), slab(w, hit.x - 60, 24, hit.x - 46, c.y, -Z - 38, -Z - 26)]) },
      { id: 'crucible', role: 'ceramic', mesh: turned(k, hit.x, [outer], [inner]), ...(o.cutaway ? {} : { opacity: 0.4 }) },
      { id: 'melt', role: 'melt', edges: false, mesh: turned(k, hit.x, [[P(0, lvl), P(14, lvl), P(14, 70), P(1.6, 81), P(1.6, 90), P(0, 90)]], [], { back: BACK }) },
      { id: 'coil', role: 'copper', edges: false, mesh: o.cutaway ? behind(k, ring) : ring },
      { id: 'jet', role: 'melt', edges: false, mesh: mergeMeshes([cone(w, Q(hit.x, 90), Q(hit.x, hit.y - 3), 1.6, 1.4, 16), w.plate([P(hit.x - 8, hit.y + 1.4), P(hit.x - 4, hit.y - 5), P(hit.x + 4, hit.y - 5), P(hit.x + 12, hit.y + 0.4)], -5, 5)]) },
      { id: 'ribbon', role: 'fresh', edges: false, mesh: strip3d(w, smoothPath, 1.8, -7, 7) },
      { id: 'bin', role: 'die2', mesh: mergeMeshes([carve(w, [quad(end.x - 44, 292, end.x + 34, FLOOR)], [quad(end.x - 39, 200, end.x + 29, FLOOR - 5)], -26, 26), slab(w, end.x - 44, 292, end.x + 34, FLOOR, -31, -26), slab(w, end.x - 44, 300, end.x + 34, FLOOR, 26, 31)]) },
      { id: 'detail-wheel', role: 'copper', mesh: k.box(dl, surf, dr, surf + 46, D + 12) },
      { id: 'detail-marks', role: 'insert', edges: false, mesh: mergeMeshes(Array.from({ length: 6 }, (_, i) => dl + drift + i * 24).filter((x) => x < dr - 3).map((x) => slab(k, x, surf + 8, x + 3, surf + 38, zd ? D + 12 : 0, (zd ? D + 12 : 0) + 0.6))) },
      { id: 'detail-solid', role: 'fresh', mesh: k.prism(layer, D), edges: false },
      { id: 'detail-puddle', role: 'melt', mesh: carve(k, [puddle], [layer], -D, o.cutaway ? -BACK : D), edges: false },
      { id: 'detail-stand', role: 'frame', mesh: slab(w, dx - 30, surf + 46, dx + 30, FLOOR, -26, o.cutaway ? 0 : 26) },
    ],
    vectors: [
      { from: k.at(dx - 40, surf + 60, zd), to: k.at(dx + 40, surf + 60, zd), kind: 'velocity' },
    ],
    labels: [
      label(k.at(c.x - 70, c.y + 54, Z), 'Internally cooled copper wheel'),
      label(k.at(hit.x - 27, 40, 0), 'Induction coil'),
      label(k.at(path[Math.min(path.length - 1, onWheel.length + 5)].x, path[Math.min(path.length - 1, onWheel.length + 5)].y, 7), 'Amorphous ribbon, 20–50 µm'),
      label(k.at(dx - 14, surf - 24, zd), 'Puddle, enlarged'),
      label(k.at(dx + 60, surf - 7, zd), 'Solid within about 1 ms'),
    ],
    viewDir: V(0.24, 0.28, 0.93),
  };
}

// ───────────────────────────── fluidity spiral ─────────────────────────────

/** Channel of the width w along a path, with round ends. */
function lane(path: readonly Pt[], w: number): Pt[] {
  if (path.length < 2) return [];
  const pts = path.filter((q, i) => i === 0 || Math.hypot(q.x - path[i - 1].x, q.y - path[i - 1].y) > 1e-3);
  if (pts.length < 2) return [];
  const dir = (i: number) => { const [a, b] = [pts[Math.max(0, i - 1)], pts[Math.min(pts.length - 1, i + 1)]]; return Math.atan2(b.y - a.y, b.x - a.x); };
  const side = (s: number) => pts.map((q, i) => { const a = dir(i); return P(q.x - (s * w * Math.sin(a)) / 2, q.y + (s * w * Math.cos(a)) / 2); });
  const cap = (i: number, back: boolean) => { const a = dir(i) + (back ? Math.PI / 2 : -Math.PI / 2); return linspace(a, a + Math.PI, 9).slice(1, -1).map((t) => P(pts[i].x + (w / 2) * Math.cos(t), pts[i].y + (w / 2) * Math.sin(t))); };
  return [...side(-1), ...cap(pts.length - 1, false), ...side(1).reverse(), ...cap(0, true)];
}
/** The same lane as a body between two depths of the plan. */
function laneBody(k: Kit, path: readonly Pt[], w: number, z0: number, z1: number): TriangleMesh {
  const pts = path.filter((q, i) => i === 0 || Math.hypot(q.x - path[i - 1].x, q.y - path[i - 1].y) > 1e-3);
  if (pts.length < 2) return mergeMeshes([]);
  const [left, right]: Pt[][] = [[], []];
  const put = (q: Pt, a: number, along: number, half: number) => {
    const c = P(q.x + along * Math.cos(a), q.y + along * Math.sin(a));
    left.push(P(c.x - half * Math.sin(a), c.y + half * Math.cos(a)));
    right.push(P(c.x + half * Math.sin(a), c.y - half * Math.cos(a)));
  };
  const n = pts.length - 1;
  const dir = (i: number) => { const [a, b] = [pts[Math.max(0, i - 1)], pts[Math.min(n, i + 1)]]; return Math.atan2(b.y - a.y, b.x - a.x); };
  const caps = linspace(0.08, Math.PI / 2, 6).slice(0, -1);
  for (const t of caps) put(pts[0], dir(0), (-w / 2) * Math.cos(t), (w / 2) * Math.sin(t));
  pts.forEach((q, i) => put(q, dir(i), 0, w / 2));
  for (const t of [...caps].reverse()) put(pts[n], dir(n), (w / 2) * Math.cos(t), (w / 2) * Math.sin(t));
  return band(k, left, right, z0, z1);
}
const flat = (m: TriangleMesh) => rotateMesh(m, 'x', -Math.PI / 2);
const YP = 214; // parting plane
const CH = { w: 10.5, d: 10.5 };
let drag: TriangleMesh | undefined;
const ticks: TriangleMesh[] = [];

export function fluiditySpiralBody(p: number, o: SolidOptions): Body {
  const f = fluiditySpiralFrame(p);
  const { wet, set, s, freeze, liquidS, mmPx, tFill, lvl, L } = f;
  const pts = f.pts.map((q) => P(q.x - f.c.x, q.y - f.c.y));
  const k = kit3d(1, 0, 180, o.cutaway);
  const w = kit3d(1, 0, 180, false);
  const plan = kit3d(1, 0, 0, false);
  const FLOOR = 306;
  const lay = (A: Pt[][], B: Pt[][], y0: number, y1: number) => flat(carve(plan, A, B, 180 - y1, 180 - y0));
  const round = (r: number, n = 72) => Array.from({ length: n }, (_, i) => P(r * Math.cos((i * TAU) / n), r * Math.sin((i * TAU) / n)));
  drag ??= mergeMeshes([lay([round(148, 120)], [lane(pts, CH.w), round(15, 40)], YP, YP + CH.d), lay([round(148, 120)], [], YP + CH.d, 264)]);
  const top = YP + 0.5;
  const lie = (path: readonly Pt[], width: number, y0: number, y1: number) => flat(laneBody(plan, path, width, 180 - y1, 180 - y0));
  const running = s > 1;
  const hot = running && freeze < 1 && liquidS > 4;
  const well = wet > 0 ? [round(14.8, 40)] : [];
  const cup = [P(0, 100), P(36, 100), P(10, 150), P(10, YP), P(0, YP)];
  const level = lerp(212, lvl, clamp((p - 0.02) / 0.12, 0, 1));
  const inCup = clipBelow(cup, level);
  if (!ticks.length) for (let mm = 50; mm / mmPx < L; mm += 50) {
    const a = along(pts, mm / mmPx);
    const n = P(-a.t.y, a.t.x);
    const big = mm % 200 === 0;
    ticks.push(lay([[7, big ? 15 : 11].flatMap((r, i) => [1, -1].map((g) => P(a.p.x + n.x * r + (i ? -g : g) * a.t.x * (big ? 1.1 : 0.7), a.p.y + n.y * r + (i ? -g : g) * a.t.y * (big ? 1.1 : 0.7))))], [], YP - 0.6, YP));
  }
  const tip = along(pts, Math.max(1, s)).p;
  const at200 = along(pts, 800 / mmPx);
  return {
    name: 'fluidity spiral test',
    parts: [
      { id: 'drag', role: 'sand', mesh: drag, edges: false },
      { id: 'scale', role: 'grit', mesh: mergeMeshes(ticks), edges: false },
      o.cutaway
        ? { id: 'sprue', role: 'ceramic', mesh: turned(k, 0, [[P(10, 150), P(36, 100), P(42, 100), P(17, 152), P(17, YP - 0.2), P(10, YP - 0.2)]]) }
        : { id: 'cope', role: 'sand', mesh: turned(w, 0, [quad(0, 122, 148, YP - 0.2), [P(0, 122), P(30, 122), P(42, 100), P(0, 100)]], [cup], { seg: 120 }), opacity: 0.22, edges: false },
      ...(well.length || running ? [{ id: 'metal', role: freeze > 0 ? ('work' as const) : ('melt' as const), edges: false, mesh: mergeMeshes([lay(well, [], top, YP + CH.d), ...(running ? [lie(partial(pts, s), CH.w - 0.3, top, YP + CH.d)] : [])]) }] : []),
      ...(freeze > 0 && (hot || set < 0.98) ? [{ id: 'liquid-core', role: 'melt' as const, edges: false, mesh: mergeMeshes([...(set < 0.98 ? [lay([round(14.6 * (1 - set) + 0.05, 40)], [], top - 0.35, top + 0.4)] : []), ...(hot ? [lie(partial(pts, liquidS), CH.w * (1 - 0.75 * freeze), top - 0.35, top + 0.4)] : [])]) }] : []),
      ...(p > 0.02 && inCup.length > 2 ? [{ id: 'head', role: set > 0.6 ? ('work' as const) : ('melt' as const), edges: false, mesh: turned(k, 0, [inCup], [], { back: BACK }) }] : []),
      ...(p > 0.02 && p < 0.6 ? [...stream3d(k, 0, 62, level, 9), ...ladle3d(k, P(3, 60), -56, 0.6, 0.9)] : []),
      { id: 'table', role: 'frame', mesh: mergeMeshes([turnAt(w, 0, 0, quad(0, 264, 160, 272), true, 96), ...[45, 135, 225, 315].map((a) => turnAt(w, 130 * Math.cos(a * DEG), 130 * Math.sin(a * DEG), quad(0, 272, 7, FLOOR), true, 20))]) },
    ],
    labels: [
      label(k.at(-36, 102, 0), 'Pouring basin with constant head'),
      label(k.at(tip.x, YP, tip.y), tFill >= 1 ? `Flow length ${Math.round(s * mmPx)} mm` : 'Metal front', 'dim'),
      label(k.at(at200.p.x - at200.t.y * 11, YP, at200.p.y + at200.t.x * 11), '800 mm', 'muted'),
      label(k.at(-128, YP + 26, 74), o.cutaway ? 'Sand drag' : 'Sand mould'),
    ],
    viewDir: V(0.06, 0.8, 0.6),
  };
}
