/** Expendable moulds of the gallery in 3D: shell, ceramic, plaster, lost foam and flaskless sand moulds (px of the drawings). */
import { BACK, carve, outside, steps, turned } from '../../core/carve3d';
import { clipBelow, type Pt } from '../../core/geometry2d';
import { kit3d, weave, type Kit } from '../../core/kit3d';
import { clamp, lerp, linspace } from '../../core/numeric';
import { BALL, GRAIN, Q, cone, field, many, scattered } from '../../core/parts3d';
import { V, label, quad, slab, type Body } from '../../core/pieces3d';
import { mergeMeshes, rotateMesh, translateMesh, type SolidOptions, type SolidPart, type SolidRole, type TriangleMesh } from '../../core/solid3d';
import { P, hash, mod } from '../../core/tech';
import type { Casting } from '../casting/frozen';
import type { Running } from '../casting/section';
import { liquidAt } from '../flow/liquid';
import flasklessFlow from '../flow/liquid/flaskless.json';
import plasterFlow from '../flow/liquid/plaster.json';
import { ceramicMoldFrame, lostFoamFrame, plasterMoldFrame, ramp, shellMoldingFrame, smooth, verticalFlasklessFrame } from './frames';
import { GLASS, drops3d, freezing, ladle3d, roundPool, stream3d } from './metal3d';

const shift = (pts: readonly Pt[], dx: number, dy: number) => pts.map((q) => P(q.x + dx, q.y + dy));
/** Moulds and vessels: glass when they are not cut open. */
const hull = (k: Kit, id: string, role: SolidRole, mesh: TriangleMesh, opt: Partial<SolidPart> = {}): SolidPart => ({ id, role, mesh, ...(k.half ? {} : { opacity: GLASS }), ...opt });
const fade = (u: number): Partial<SolidPart> => (u < 0.995 ? { opacity: Math.max(0.02, u) } : {});
/** Table with four legs, its top at y. */
const table = (k: Kit, x0: number, x1: number, y: number, floor: number, d: number): TriangleMesh => mergeMeshes([
  slab(k, x0, y, x1, y + 8, -d, d),
  ...[x0 + 4, x1 - 14].flatMap((x) => [-d + 4, d - 14].map((z) => slab(k, x, y + 8, x + 10, floor, z, z + 10))),
]);

/** Metal in a cavity of revolution: running in, then freezing. `half` = right half of its section (r, y), `rs` = radius of the sprue down to ys. */
function roundCasting(k: Kit, ax: number, half: readonly Pt[], roof: readonly (readonly [number, number])[], yf: number, rs: number, ys: number, m: Running, fillU: number, sol: number, c: Casting): SolidPart[] {
  if (fillU <= 0) return [];
  const both = [half.map((q) => P(ax + q.x, q.y)), half.map((q) => P(ax - q.x, q.y))];
  if (sol > 0) return [{ id: 'casting', role: 'work', mesh: turned(k, ax, [half]) }, ...(k.half ? freezing(k, 'casting', [{ c, u: sol, into: both }]) : [])];
  if (fillU >= 1) return [{ id: 'casting', role: 'melt', mesh: turned(k, ax, [half], [], { back: BACK }), edges: false }];
  const t = m.top(ax);
  return [
    { id: 'casting', role: 'melt', mesh: mergeMeshes([roundPool(k, ax, roof, () => yf, m.top), ...(t < ys - 0.5 ? [turned(k, ax, [quad(0, Math.max(t, half[0].y), rs, ys)], [], { back: BACK })] : [])]), edges: false },
    ...drops3d(k, 'spray', m.drops),
  ];
}

// ───────────────────────────── shell molding ─────────────────────────────

export function shellMoldingBody(p: number, o: SolidOptions): Body {
  const { c, w, h, phi, d, yP, inner, rot, sand, lift, up, shellPoly, pattern, ax, show, fillU, sol, m, c1 } = shellMoldingFrame(p);
  const k = kit3d(1, 380, 170, o.cutaway);
  const FLOOR = 322;
  // the raised part of the pattern is as deep as the box between z = ±B, the dump box ends at ±D
  const [B, D] = [44, 72];
  const [xl, xr] = [c.x - w / 2, c.x + w / 2];
  const flat = quad(xl, yP + 12, xr, yP + 12 + d);
  const low = [...shellPoly.slice(6), P(xl, yP + 12), P(xr, yP + 12)]; // underside of the shell down from the flange
  const deep = quad(xl, yP + 12 + d, xr, c.y + h / 2);
  const level = (pts: Pt[]) => clipBelow(rot(pts), sand.level);
  const lay = (list: { d: number; A: Pt[][]; B?: Pt[][] }[], back = 0) => steps(k, list, back);
  const zf = o.cutaway ? 0 : D + 8;
  const box = mergeMeshes([
    carve(k, [rot(quad(xl - 8, yP + 13, xr + 8, c.y + h / 2 + 8))], [rot(quad(xl, yP, xr, c.y + h / 2))], -D, o.cutaway ? 0 : D),
    k.plate(rot(quad(xl - 8, yP + 13, xr + 8, c.y + h / 2 + 8)), -D - 8, -D),
    ...(o.cutaway ? [] : [k.plate(rot(quad(xl - 8, yP + 13, xr + 8, c.y + h / 2 + 8)), D, D + 8)]),
  ]);
  const tumble = phi > 20 && phi < 160;
  // hoist that lifts the pattern once the box is upright again
  const hook = ramp(p, 0.64, 0.66);
  const yHook = lerp(30, yP - 4, hook) - lift;
  // assembled mould: comes down into the flask, then the shot is filled in
  const down = 46 * (1 - smooth(ramp(p, 0.73, 0.765)));
  const R = { out: 58, cav: 46, s: 16, bore: 5 };
  const shell = [P(R.bore, 86), P(R.s, 86), P(R.s, 138), P(R.out, 138), P(R.out, 218), P(0, 218), P(0, 206), P(R.cav, 206), P(R.cav, 150), P(R.bore, 150)];
  const shot = lerp(234, 100, ramp(p, 0.76, 0.79));
  const [fx0, fx1, F] = [ax - 84, ax + 84, 80];
  const inShell = (x: number, y: number, z: number) => { const r = Math.hypot(x - ax, z); return y > 134 && y < 222 ? r < R.out + 4 : r < R.s + 4; };
  const balls: { at: ReturnType<Kit['at']>; s: number }[] = [];
  const pitch = 8.4;
  if (shot < 233) {
    for (let j = 0; shot + 4 + j * 7.3 < 232; j++) for (let i = 0; i < 20; i++) {
      const [x, y] = [fx0 + 4.5 + ((j % 2) * 4.2) + i * pitch, shot + 4 + j * 7.3];
      if (x < fx1 - 3 && !inShell(x, y, 0)) balls.push({ at: k.at(x, y, o.cutaway ? -1.6 : F - 1.6), s: 4.2 });
    }
    for (let j = 0; j < 20; j++) for (let i = 0; i < 20; i++) {
      const [x, z] = [fx0 + 4.5 + ((j % 2) * 4.2) + i * pitch, -F + 4.5 + j * 7.3];
      if (x < fx1 - 3 && z < (o.cutaway ? -5 : F - 5) && !inShell(x, 110, z)) balls.push({ at: k.at(x, shot + 1.2, z), s: 4.2 });
    }
  }
  const bed = [quad(fx0, shot, fx1, 234)];
  const spot = up(rot([P(c.x, yP + 22)]))[0];
  return {
    name: 'shell molding with a dump box',
    parts: [
      hull(k, 'box', 'frame', box, o.cutaway ? {} : { opacity: 0.3 }),
      { id: 'trunnion', role: 'ram', mesh: mergeMeshes([k.rod('z', -D - 40, -D - 8, 11, c), ...(o.cutaway ? [] : [k.rod('z', D + 8, D + 40, 11, c)])]) },
      { id: 'stand', role: 'frame', mesh: mergeMeshes([
        ...(o.cutaway ? [-1] : [-1, 1]).map((s) => slab(k, c.x - 16, c.y - 18, c.x + 16, FLOOR, Math.min(s * (D + 22), s * (D + 36)), Math.max(s * (D + 22), s * (D + 36)))),
        slab(k, c.x - 12, 8, c.x + 12, c.y - 18, -D - 36, -D - 22), slab(k, c.x - 60, 8, c.x + 60, 20, -D - 36, 12), slab(k, 60, FLOOR, 690, FLOOR + 8, -D - 50, D + 50),
      ]) },
      { id: 'hoist', role: 'ram', mesh: mergeMeshes([-46, 46].map((x) => k.rod('y', 20, yHook, 4.5, { x: c.x + x, z: -8 }))) },
      { id: 'sand', role: 'sand', mesh: lay([{ d: B, A: [sand.pts] }, { d: B + Math.max(d, 0.01), A: [level(d > 0.3 ? [...inner.slice(0, 6), P(xr, c.y + h / 2), P(xl, c.y + h / 2)] : deep)] }, { d: D, A: [level(deep)] }]), edges: false },
      ...(tumble ? [many('falling', 'sand', GRAIN, scattered(k, Q(c.x - 74, sand.level - 60, -D + 12), Q(c.x + 74, sand.level - 6, o.cutaway ? -4 : D - 12), 90, 2.4, Math.floor(p * 160)))] : []),
      ...(d > 0.3 ? [{ id: 'shell', role: 'resin' as const, mesh: lay([{ d: B, A: [up(rot(shellPoly))] }, { d: B + d, A: [up(rot(low))] }, { d: D, A: [up(rot(flat))] }]), edges: false }] : []),
      { id: 'pattern', role: 'tool', mesh: lay([{ d: B, A: [up(rot(pattern))] }, { d: D + 8, A: [up(rot(quad(xl - 8, yP - 4, xr + 8, yP + 12)))] }]) },
      hull(k, 'flask', 'frame', mergeMeshes([carve(k, [quad(ax - 92, 96, ax + 92, 242)], [quad(fx0, 90, fx1, 234)], -F, o.cutaway ? 0 : F), slab(k, ax - 92, 96, ax + 92, 242, -F - 8, -F), ...(o.cutaway ? [] : [slab(k, ax - 92, 96, ax + 92, 242, F, F + 8)])]), o.cutaway ? {} : { opacity: 0.2 }),
      { id: 'table', role: 'frame', mesh: table(k, ax - 104, ax + 104, 242, FLOOR, F + 14) },
      ...(shot < 233 ? [
        hull(k, 'shot-bed', 'powder', steps(k, [{ d: F, A: bed, B: [quad(ax - R.out, 138, ax + R.out, 218), quad(ax - R.s, 60, ax + R.s, 140)] }]), { edges: false, ...(o.cutaway ? {} : { opacity: 0.2 }) }),
        ...(o.cutaway ? [{ id: 'shot-behind', role: 'powder' as const, edges: false, mesh: slab(k, fx0, shot, fx1, 234, -F, -R.out - 2) }] : []),
        many('shot', 'ram', BALL, balls),
      ] : []),
      ...(show > 0.01 ? [{ id: 'mould', role: 'resin' as const, mesh: turned(k, ax, [shift(shell, 0, -down)]), ...(o.cutaway ? fade(show) : { opacity: 0.4 * show }) }] : []),
      ...(show > 0.01 ? [{ id: 'joint', role: 'grit' as const, edges: false, mesh: turned(k, ax, [quad(R.out - 0.5, 175.4 - down, R.out + 0.5, 176.6 - down)]), ...fade(show) }] : []),
      ...roundCasting(k, ax, [P(0, 92), P(R.bore, 92), P(R.bore, 150), P(R.cav, 150), P(R.cav, 206), P(0, 206)], [[R.bore, 100], [R.cav, 150]], 206, R.bore, 150, m, fillU, sol, c1),
      ...(fillU > 0 && fillU < 1 ? [...stream3d(k, ax, 58, Math.min(205, (m.top(ax) || 205) + 1), 7), ...ladle3d(k, P(ax + 3, 56), -52 - 8 * fillU, 0.75 - 0.4 * fillU, 0.9)] : []),
    ],
    labels: [
      label(k.at(spot.x, spot.y, zf), 'Metal pattern, 175–370 °C'),
      ...(d > 2 && phi < 90 ? [label(k.at(c.x - 62, yP + 12 + d / 2 - lift, zf ? D : 0), 'Cured shell')] : []),
      label(k.at(rot([P(c.x + 40, c.y + h / 2 - 20)])[0].x, clamp(rot([P(c.x + 40, c.y + h / 2 - 20)])[0].y, sand.level + 12, 400), zf ? D : 0), 'Resin-coated sand in the dump box'),
      ...(shot < 233 ? [label(k.at(ax + 74, shot + 20, o.cutaway ? 0 : F), 'Steel shot')] : []),
      ...(show > 0.9 ? [label(k.at(ax - R.out + 4, 212, 0), 'Two shells clamped')] : []),
    ],
    viewDir: V(0.2, 0.34, 0.92),
  };
}

// ───────────────────────────── ceramic mould ─────────────────────────────

export function ceramicMoldBody(p: number, o: SolidOptions): Body {
  const { x0, yB, pour, strip, fire, slurry, run, gel, ax, ay, show, fillU, sol, m, c1 } = ceramicMoldFrame(p);
  const k = kit3d(1, 380, 180, o.cutaway);
  const FLOOR = 322;
  const cx = x0 + 110;
  // the pattern is a stepped round part
  const pat = [P(52, yB), P(46, yB - 44), P(18, yB - 44), P(12, yB - 78), P(0, yB - 78)];
  const height = (r: number) => (r >= 52 ? yB : r >= 46 ? lerp(yB - 44, yB, (r - 46) / 6) : r >= 18 ? yB - 44 : r >= 12 ? lerp(yB - 78, yB - 44, (r - 12) / 6) : yB - 78);
  const lv = slurry.level;
  const cast = shift([P(0, lv), P(98, lv), P(98, yB), ...pat], 0, -strip);
  const heat = Math.sin(Math.PI * fire);
  const leave = smooth(ramp(p, 0.26, 0.32));
  const down = 52 * (1 - show);
  // fired halves round the cavity
  const cav = [P(0, 78), P(6, 78), P(6, 112), P(14, 118), P(14, 126), P(20, 130), P(20, ay), P(62, ay), P(62, ay + 34), P(0, ay + 34)];
  const hole = [P(0, 60), P(6, 60), ...cav.slice(2)];
  const cup = [P(6, 92), P(18, 70), P(23, 70), P(12, 92)];
  const flames = Array.from({ length: 11 }, (_, i) => {
    const [r, a] = [i === 0 ? 0 : 46 + 26 * (i % 2), (i * 2 * Math.PI) / 10];
    const f = (16 + 9 * Math.sin(fire * 60 + 2.1 * i) + 4 * Math.sin(fire * 97 + i)) * Math.min(1, 5 * heat);
    return { x: cx + r * Math.cos(a), z: o.cutaway ? -Math.abs(r * Math.sin(a)) - 4 : r * Math.sin(a), f };
  });
  const post = (x: number) => mergeMeshes([slab(k, x - 6, 30, x + 6, yB + 18, -12, 0)]);
  return {
    name: 'ceramic-mold casting',
    parts: [
      { id: 'pattern', role: 'tool', mesh: turned(k, cx, [[P(0, yB - 78), ...[...pat].reverse().slice(1), P(116, yB), P(116, yB + 18), P(0, yB + 18)]]) },
      { id: 'table', role: 'frame', mesh: mergeMeshes([table(k, cx - 146, cx + 146, yB + 18, FLOOR, 124), table(k, ax - 124, ax + 124, 238, FLOOR, 116), slab(k, cx - 170, FLOOR, ax + 150, FLOOR + 8, -140, 140)]) },
      hull(k, 'flask', 'die', turned(k, cx, [quad(98, 96 - strip, 110, yB - strip)]), o.cutaway ? {} : { opacity: 1 }),
      { id: 'lift', role: 'ram', mesh: mergeMeshes([-1, 1].flatMap((s) => [slab(k, Math.min(cx + s * 109, cx + s * 142), 150 - strip, Math.max(cx + s * 109, cx + s * 142), 162 - strip, -18, 0)])) },
      { id: 'posts', role: 'frame', mesh: mergeMeshes([post(cx - 134), post(cx + 134)]) },
      ...(pour > 0 && pour < 1 ? [{ id: 'slurry', role: 'resin' as const, tint: ['ceramic', 0.55] as [SolidRole, number], edges: false, mesh: roundPool(k, cx, [[98, 60]], height, run.top) }, ...drops3d(k, 'spray', run.drops, 'resin')] : []),
      ...(pour >= 1 ? [{ id: 'slurry', role: gel < 1 ? ('resin' as const) : ('ceramic' as const), mesh: turned(k, cx, [cast]), ...(gel < 1 ? { tint: ['ceramic', 0.55 + 0.45 * gel] as [SolidRole, number], edges: false } : heat > 0.01 && fire < 1 ? { tint: ['hot', 0.6 * heat] as [SolidRole, number] } : {}) }] : []),
      ...(heat > 0.03 && fire < 1 ? [{ id: 'flames', role: 'spark' as const, opacity: 0.75, edges: false, mesh: mergeMeshes(flames.map((q) => cone(k, Q(q.x, lv - strip, q.z), Q(q.x, lv - strip - q.f, q.z), 5, 0.4, 12))) }] : []),
      ...(p < 0.32 ? ladle3d(k, P(214 + 150 * leave, 64 - 100 * leave), -48 - 20 * pour, 0.8 - 0.62 * pour, 0.95, { wall: 'ram', metal: 'resin' }).map((q): SolidPart => ({ ...q, id: `slurry-${q.id}`, ...fade(1 - leave) })) : []),
      ...(pour > 0 && pour < 1 ? stream3d(k, 213, 66, (run.top(214) || yB) + 1, 7, 'resin').map((q): SolidPart => ({ ...q, id: 'slurry-stream', tint: ['ceramic', 0.55] })) : []),
      ...(show > 0.01 ? [
        hull(k, 'mould-low', 'ceramic', turned(k, ax, [quad(0, ay, 96, 238)], [hole]), o.cutaway ? fade(show) : { opacity: GLASS * show }),
        hull(k, 'mould-top', 'ceramic', turned(k, ax, [shift(quad(0, 92, 96, ay), 0, -down), shift(cup, 0, -down)], [shift(hole, 0, -down)]), o.cutaway ? fade(show) : { opacity: GLASS * show }),
        hull(k, 'rings', 'die2', mergeMeshes([turned(k, ax, [quad(96, 92 - down, 106, ay - 0.5 - down)]), turned(k, ax, [quad(96, ay + 0.5, 106, 238)])]), o.cutaway ? fade(show) : { opacity: GLASS * show }),
      ] : []),
      ...roundCasting(k, ax, cav, [[6, 90], [14, 118], [20, 130], [62, ay]], ay + 34, 6, 118, m, fillU, sol, c1),
      ...(fillU > 0 && fillU < 1 ? [...stream3d(k, ax, 48, Math.min(ay + 33, (m.top(ax) || ay + 33) + 1), 8), ...ladle3d(k, P(ax + 3, 46), -54 - 8 * fillU, 0.7 - 0.35 * fillU, 0.85)] : []),
    ],
    labels: [
      label(k.at(cx + 20, yB + 8, o.cutaway ? 0 : 112), 'Pattern and plate'),
      ...(pour >= 1 ? [label(k.at(cx - 74, lv + 24 - strip, o.cutaway ? 0 : 60), gel < 1 ? 'Zircon / silica slurry + gelling agent' : fire > 0 ? 'Fired ceramic mould' : 'Gelled ceramic')] : []),
      ...(show > 0.9 ? [label(k.at(ax + 100, ay, o.cutaway ? 0 : 30), 'Parting line'), label(k.at(ax - 80, 216, 0), 'Fired halves assembled')] : []),
    ],
    viewDir: V(0.18, 0.42, 0.89),
  };
}

// ───────────────────────────── plaster mould ─────────────────────────────

export function plasterMoldBody(p: number, o: SolidOptions): Body {
  const { bake, u, pour, sol, FULL, cav, part, c } = plasterMoldFrame(p);
  const k = kit3d(1, 285, 165, o.cutaway);
  const [B, S, D] = [46, 6, 66]; // half depth of the part, of the gating, of the mould
  const block = (y0: number, y1: number) => steps(k, [{ d: S, A: [quad(110, y0, 460, y1)], B: [cav] }, { d: B, A: [quad(110, y0, 460, y1)], B: [part] }, { d: D, A: [quad(110, y0, 460, y1)] }]);
  const metal = clipBelow(cav, FULL);
  const white: Partial<SolidPart> = { edges: false, tint: ['fiber', 0.5] };
  const run = u > 0 ? weave(liquidAt(plasterFlow, u)) : [];
  const steam = Array.from({ length: 46 }, (_, i) => {
    const t = mod(bake * 3 + hash(i), 1);
    const q = Q(lerp(120, 450, hash(i, 2)), 74 - 46 * t + 4 * Math.sin(7 * t + i), lerp(-D + 6, o.cutaway ? -4 : D - 6, hash(i, 3)));
    return { at: k.at(q.x, q.y, q.z), s: (1.6 + 3 * t) * Math.sin(Math.PI * t) + 0.01 };
  });
  return {
    name: 'plaster-mold casting',
    parts: [
      hull(k, 'cope', 'ceramic', block(76, 145.6), white),
      hull(k, 'drag', 'ceramic', block(146.4, 262), white),
      hull(k, 'cup', 'ceramic', turned(k, 170, [[P(6, 78), P(6, 74), P(16, 58), P(20, 58), P(20, 78)]]), white),
      { id: 'flask', role: 'frame', mesh: mergeMeshes([[100, 110], [460, 470]].flatMap(([a, b]) => [slab(k, a, 88, b, 145, -D, o.cutaway ? 0 : D), slab(k, a, 147, b, 262, -D, o.cutaway ? 0 : D)])) },
      { id: 'clamps', role: 'ram', mesh: mergeMeshes([90, 470].map((x) => slab(k, x, 128, x + 10, 164, -30, -14))) },
      { id: 'plate', role: 'frame', mesh: mergeMeshes([slab(k, 88, 262, 482, 274, -D - 12, D + 12)]) },
      ...(bake < 1 ? [many('moisture', 'fluid', BALL, steam, 0.75 * (1 - bake))] : []),
      ...(u > 0 && sol <= 0 ? [{ id: 'metal', role: 'melt' as const, edges: false, mesh: steps(k, [{ d: S, A: [run], B: [outside(cav)] }, { d: B, A: [run], B: [outside(part)] }], BACK) }] : []),
      ...(sol > 0 ? [{ id: 'metal', role: 'work' as const, edges: false, mesh: steps(k, [{ d: S, A: [metal] }, { d: B, A: [part] }], BACK) }, ...(o.cutaway ? freezing(k, 'metal', [{ c, u: sol }], -BACK) : [])] : []),
      ...(pour > 0 && pour < 1 ? [...stream3d(k, 170, 34, 62, 9), ...ladle3d(k, P(174, 32), -52 - 10 * pour, 0.75 - 0.45 * pour, 0.8)] : []),
    ],
    labels: [
      label(k.at(122, 190, o.cutaway ? 0 : D), 'Gypsum plaster'),
      label(k.at(398, 80, 0), 'Open riser / vent'),
      label(k.at(306, 205, 0), 'Thin-wall part'),
      label(k.at(170, 60, o.cutaway ? 0 : 12), 'Pouring cup and sprue'),
    ],
    viewDir: V(0.24, 0.36, 0.9),
  };
}

// ───────────────────────────── lost foam ─────────────────────────────

export function lostFoamBody(p: number, o: SolidOptions): Body {
  const { x0, x1, yB, lower, sandU, fillU, sol, cl, inGate, bores, c1, sprueU, runU, blockU, level, runX, down, gates, front, gap, sandTop } = lostFoamFrame(p);
  const k = kit3d(1, 380, 180, o.cutaway);
  const [B, G, D] = [54, 8, 88]; // half depth of the block, of the gating, of the flask
  const dy = -lower;
  const xs = [344, 446];
  const [yb0, yb1] = [128, 226];
  /** Block with its two blind bores. */
  const engine = (off: number) => k.block(290, yb0 + off, 500, yb1 + off, B, {
    cuts: bores.map((b) => shift(b, 0, off)),
    shells: xs.map((x) => k.wall(k.turn(x, quad(0, yb0 + off, 22, 202 + off)), { y: yb0 + off })),
    open: { top: xs.map((x) => Array.from({ length: 48 }, (_, i) => P(x + 22 * Math.cos((i * Math.PI) / 24), 22 * Math.sin((i * Math.PI) / 24)))) },
  });
  const gating = [P(220, 64), P(236, 64), P(236, 244), P(300, 244), P(300, 226), P(330, 226), P(330, 244), P(440, 244), P(440, 226), P(470, 226), P(470, 244), P(486, 244), P(486, 258), P(220, 258)];
  const parts: SolidPart[] = [];
  const add = (id: string, role: SolidRole, mesh: TriangleMesh, opt: Partial<SolidPart> = {}) => { if (mesh.indices.length) parts.push({ id, role, mesh, ...opt }); };
  // ── flask and sand
  const wallAt = (z0: number, z1: number) => slab(k, x0 - 10, 70, x1 + 10, yB, z0, z1);
  parts.push(hull(k, 'flask', 'frame', mergeMeshes([k.box(x0 - 10, 70, x0, yB, D), k.box(x1, 70, x1 + 10, yB, D), wallAt(-D - 10, -D), ...(o.cutaway ? [] : [wallAt(D, D + 10)])]), o.cutaway ? {} : { opacity: 0.16 }));
  add('base', 'frame', mergeMeshes([slab(k, x0 - 24, yB, x1 + 24, yB + 12, -D - 24, D + 24), ...[x0 + 10, x1 - 34].map((x) => slab(k, x, yB + 12, x + 24, yB + 26, -D, D))]));
  if (sandU > 0 && sandTop < yB) {
    const inside = sandTop <= yb0 + 1 && fillU > 0;
    parts.push(hull(k, 'sand', 'sand', k.block(x0, sandTop, x1, yB, D, { cuts: [weave([cl, inGate])], shells: inside ? [k.wall(k.box(290, yb0, 500, yb1, B))] : [] }), { edges: false, ...(o.cutaway ? {} : { opacity: 0.2 }) }));
    const t = Math.max(yb0, sandTop);
    if (t < 201) add('sand-bores', 'sand', translateMesh(mergeMeshes(xs.map((x) => k.turn(x, quad(0, t, 21.8, 202)))), 0, 0, o.cutaway ? 0.5 : 0), { edges: false });
  }
  // ── foam pattern: eaten away by the metal
  const grid = (z: number) => linspace(-B, z, o.cutaway ? 10 : 19);
  const [X, Zf] = [linspace(290, 500, 57), grid(o.cutaway ? -0.2 : B)];
  /** Front of the metal in the block: a dome above each gate, in depth as on the sheet. */
  const surface = (off: number) => {
    const line = front(off);
    return (x: number, z: number) => {
      const i = clamp((x - 290) / 5, 0, 41.999);
      const y = lerp(line[Math.floor(i)].y, line[Math.floor(i) + 1].y, i % 1);
      const far = Math.exp(-((z / 46) ** 2));
      return clamp(lerp(level + 0.35 * bulge0 - off, y, far), yb0, yb1);
    };
  };
  const bulge0 = 34 * Math.sqrt(Math.max(0, Math.sin(Math.PI * Math.min(1, blockU * 1.02))));
  const eaten = [quad(200, 40, 260, sprueU >= 1 ? 300 : down), ...(runU > 0 ? [quad(200, 243.9, runX, 262)] : []), ...(runU >= 1 ? [quad(290, 220, 480, 262)] : [])];
  if (runU < 1) add('foam-gating', 'foam', steps(k, [{ d: G, A: [shift(gating, 0, dy)], B: fillU > 0 ? eaten : [] }]));
  if (blockU <= 0) add('foam', 'foam', engine(dy));
  else if (blockU < 1 && level > 130) { const f = surface(gap); add('foam', 'foam', field(k, X, Zf, () => yb0, f), { edges: false, ...(o.cutaway ? {} : { opacity: 0.5 }) }); }
  // ── metal
  if (fillU > 0 && sol <= 0) {
    const m: TriangleMesh[] = [];
    const dome = (n: number, f: (v: number) => Pt) => linspace(-1, 1, n + 1).map(f);
    if (sprueU > 0) m.push(steps(k, [{ d: G, A: [[P(220, 64), P(236, 64), ...dome(10, (v) => P(228 - 8 * v, down - (sprueU < 1 ? 9 * v * v : 0)))]] }], BACK));
    if (runU > 0) m.push(steps(k, [{ d: G, A: [[P(236, 244), ...dome(10, (v) => P(runX - (runU < 1 ? 12 * v * v : 0), 251 + 7 * v)), P(236, 258)]] }], BACK));
    if (runU >= 1) for (const g of gates) m.push(steps(k, [{ d: G, A: [clipBelow(g.map((q) => P(q.x, clamp(q.y, yb1, 244))), lerp(244, yb1, clamp(blockU / 0.03, 0, 1)))] }], BACK));
    if (blockU > 0) { const f = surface(0); m.push(field(k, X, Zf, f, yb1)); }
    add('metal', 'melt', mergeMeshes(m), { edges: false });
  }
  if (sol > 0) {
    add('metal', 'work', mergeMeshes([engine(0), steps(k, [{ d: G, A: [gating] }])]));
    if (o.cutaway) parts.push(...freezing(k, 'metal', [{ c: c1, u: sol, into: [cl, inGate, ...bores] }]));
  }
  // ── gas that leaves through the coating into the sand
  if (fillU > 0 && fillU < 1) {
    const puffs = Array.from({ length: 34 }, (_, i) => {
      const t = mod(fillU * 5 + hash(i), 1);
      const s = i % 2 ? 1 : -1;
      const y = (blockU > 0 ? Math.min(224, level) : 240) - 4 + 10 * (hash(i, 2) - 0.5) - 34 * t;
      return { at: k.at((s < 0 ? 290 : 500) + s * (3 + 60 * t), y, o.cutaway ? 1.4 : (hash(i, 5) - 0.5) * 90), s: (1.8 + 1.4 * t) * Math.min(1, 3 * (1 - t)) };
    });
    parts.push(many('gas', 'rubber', BALL, puffs, 0.5));
  }
  if (sandU > 0 && sandU < 1) parts.push(many('rain', 'sand', GRAIN, Array.from({ length: 170 }, (_, i) => {
    const [x, z] = [x0 + 8 + hash(i) * (x1 - x0 - 16), lerp(-D + 6, o.cutaway ? -3 : D - 6, hash(i, 7))];
    return { at: k.at(x, lerp(36, sandTop, mod(sandU * 9 + hash(i, 3), 1)), z), s: 2.1 };
  })));
  add('cup', 'ceramic', turned(k, 228, [shift([P(8, 64), P(20, 44), P(24, 44), P(12, 64)], 0, dy)]));
  if (fillU > 0 && fillU < 1) parts.push(...stream3d(k, 228, 34, 66, 9), ...ladle3d(k, P(231, 32), -50 - 12 * fillU, 0.85 - 0.5 * fillU, 0.9));
  const f0 = gap ? front(3)[21].y : 0;
  return {
    name: 'lost-foam casting',
    parts,
    vectors: sandU > 0 && sandU < 1 ? [{ from: k.at(x1 + 34, 170, 0), to: k.at(x1 + 34, 214, 0), kind: 'velocity', label: 'vibration' }] : [],
    labels: [
      ...(blockU < 0.6 ? [label(k.at(395, 150 + dy, o.cutaway ? 0 : B), 'Coated EPS pattern')] : []),
      ...(sandU > 0.4 ? [label(k.at(570, 236, o.cutaway ? 0 : D), 'Unbonded dry sand')] : []),
      ...(gap ? [label(k.at(396, f0, 0), 'Vapour gap')] : []),
      ...(sol > 0 ? [label(k.at(395, 216, 0), 'Casting replaces the foam')] : []),
      label(k.at(248, 46 + dy, o.cutaway ? 0 : 4), 'Pouring cup'),
    ],
    viewDir: V(0.22, 0.36, 0.9),
  };
}

// ───────────────────────────── vertical flaskless ─────────────────────────────

export function verticalFlasklessBody(p: number, o: SolidOptions): Body {
  const { u, T, open, xS, top, bot, shot, squeeze, push, xLine, xRam, strip, face, hole, poured, c, a, up: lift, pour } = verticalFlasklessFrame(p);
  // the plate swings a little higher than on the sheet: its raised pattern must clear the cakes
  const up = 1.35 * lift;
  const piv = P(xS + 16, top - 4 - up);
  const k = kit3d(1, 420, 170, o.cutaway);
  const [B, S, D] = [36, 5.5, 58]; // half depth of the cavity, of the sprue, of the cake
  const END = 772;
  const FLOOR = 322;
  const body = (xl: number) => [...face(xl, 1), ...face(xl + T, -1).reverse()];
  const beyond = [quad(END, 0, 2000, 400)];
  /** Cake of sand with a half cavity in both faces and half a sprue at its upper edge. */
  const cake = (xl: number) => {
    const sprue = [quad(xl - 1, top - 2, xl + 5, 137), quad(xl + T - 5, top - 2, xl + T + 1, 137)];
    return steps(k, [{ d: S, A: [body(xl)], B: [...sprue, ...beyond] }, { d: B, A: [body(xl)], B: beyond }, { d: D, A: [quad(xl, top, xl + T, bot)], B: beyond }]);
  };
  const cakes: TriangleMesh[] = [];
  const melt: TriangleMesh[] = [];
  const solid: TriangleMesh[] = [];
  const frozen: Parameters<typeof freezing>[2][number][] = [];
  const sprueOf = [quad(-20, 0, 20, 137)];
  for (let i = push >= 1 ? -1 : 0; i < 5; i++) {
    const xl = xLine + i * T + strip;
    if (xl > END - 2) continue;
    cakes.push(cake(xl));
    if (i < 0 || (i === 0 && push < 0.98) || xl > END - 14) continue;
    const t = i - 1 + u;
    const run = ramp(t, 0.04, 0.44);
    const sol = ramp(t, 0.44, 3.2);
    const at = (l: readonly Pt[]) => shift(l, xl, 0);
    if (sol > 0) {
      solid.push(steps(k, [{ d: S - 0.2, A: [at(poured)] }, { d: B - 0.2, A: [at(poured)], B: [at(sprueOf[0])] }], BACK));
      frozen.push({ c, u: sol, map: (q) => P(q.x + xl, q.y) });
    } else if (run > 0) {
      const l = at(weave(liquidAt(flasklessFlow, run)));
      melt.push(steps(k, [{ d: S - 0.2, A: [l], B: [outside(at(hole))] }, { d: B - 0.2, A: [l], B: [outside(at(hole)), at(sprueOf[0])] }], BACK));
    }
  }
  const grown: SolidPart[] = [];
  if (u < 0.56) {
    const [l, r] = [xRam, xS];
    const now = [...face(l, 1), ...face(r, -1).reverse()];
    if (shot >= 1) cakes.push(steps(k, [{ d: B, A: [now] }, { d: D, A: [quad(l, top, r, bot)] }]));
    else if (shot > 0.01) {
      // the same level over the whole depth
      const area = (q: readonly Pt[]) => Math.abs(q.reduce((s, v, i) => { const w = q[(i + 1) % q.length]; return s + v.x * w.y - w.x * v.y; }, 0)) / 2;
      let [y0, y1] = [top, bot];
      for (let i = 0; i < 24; i++) { const m = (y0 + y1) / 2; if (area(clipBelow(now, m)) > shot * area(now)) y0 = m; else y1 = m; }
      cakes.push(steps(k, [{ d: B, A: [clipBelow(now, y1)] }, { d: D, A: [quad(l, y1, r, bot)] }]));
      grown.push(many('shot', 'sand', GRAIN, Array.from({ length: 120 }, (_, i) => ({ at: k.at(lerp(l + 18, r - 18, hash(i)), lerp(top - 10, y1, mod(shot * 5 + hash(i, 2), 1)), lerp(-D + 5, o.cutaway ? -2 : D - 5, hash(i, 4))), s: 2.2 }))));
    }
  } else if (push < 1) cakes.push(cake(xRam));
  /** Pattern plate: raised pattern and half sprue in the middle, flat towards the sides. `s` = side of the raised face. */
  const patternPlate = (x: number, s: 1 | -1) => {
    const back = quad(Math.min(x, x - s * 14), top, Math.max(x, x - s * 14), bot);
    const rib = quad(Math.min(x, x + s * 4.6), top, Math.max(x, x + s * 4.6), 137);
    return steps(k, [{ d: S, A: [[...face(x, s), P(x - s * 14, bot), P(x - s * 14, top)], rib] }, { d: B, A: [[...face(x, s), P(x - s * 14, bot), P(x - s * 14, top)]] }, { d: D, A: [back] }]);
  };
  const swung = rotateMesh(translateMesh(patternPlate(xS, -1), 0, up, 0), 'z', -a, k.at(piv.x, piv.y));
  const cx0 = xS - open - 60;
  const zf = o.cutaway ? 0 : D;
  return {
    name: 'vertical flaskless molding',
    parts: [
      { id: 'cakes', role: 'sand', mesh: mergeMeshes(cakes), edges: false },
      ...grown,
      ...(melt.length ? [{ id: 'melt', role: 'melt' as const, mesh: mergeMeshes(melt), edges: false }] : []),
      ...(solid.length ? [{ id: 'castings', role: 'work' as const, mesh: mergeMeshes(solid), edges: false }] : []),
      ...(o.cutaway ? freezing(k, 'castings', frozen, -BACK) : []),
      { id: 'bed', role: 'frame', mesh: mergeMeshes([slab(k, 170, bot, END, bot + 14, -D - 14, D + 14), ...[190, 350, 540, 740].map((x) => slab(k, x - 8, bot + 14, x + 12, FLOOR, -D - 6, D + 6)), slab(k, 6, FLOOR, END, FLOOR + 8, -D - 34, D + 34)]) },
      hull(k, 'chamber', 'die', mergeMeshes([
        carve(k, [quad(cx0, top - 14, xS - 4, top)], [quad(xS - open + 6, 0, xS - 12, 200)], -D, zf), slab(k, cx0, top - 14, xS - 4, bot, -D - 12, -D), ...(o.cutaway ? [] : [slab(k, cx0, top - 14, xS - 4, bot, D, D + 12)]),
      ]), o.cutaway ? {} : { opacity: 0.4 }),
      { id: 'hopper', role: 'frame', mesh: steps(k, [{ d: 44, A: [[P(xS - open + 2, top - 14), P(xS - open + 2, 41), P(xS - open - 18, 14), P(xS + 18, 14), P(xS - 8, 41), P(xS - 8, top - 14)]], B: [[P(xS - open + 6, top - 14), P(xS - open + 6, 40), P(xS - open - 14, 12), P(xS + 14, 12), P(xS - 12, 40), P(xS - 12, top - 14)]] }, { d: 48, A: [[P(xS - open + 2, top - 14), P(xS - open + 2, 41), P(xS - open - 18, 14), P(xS + 18, 14), P(xS - 8, 41), P(xS - 8, top - 14)]] }]) },
      { id: 'hopper-sand', role: 'sand', edges: false, mesh: k.prism([P(xS - open + 6, top - 14), P(xS - open + 6, 40), P(xS - open - 9, 19), P(xS + 9, 19), P(xS - 12, 40), P(xS - 12, top - 14)], 44) },
      { id: 'ram-plate', role: 'tool', mesh: patternPlate(xRam, 1) },
      { id: 'ram', role: 'ram', mesh: kit3d(1, 420, 170, false).rod('x', 60, xRam - 14, 16, { y: 166 }) },
      { id: 'cylinder', role: 'frame', mesh: mergeMeshes([k.turnX(166, [P(14, 16.4), P(92, 16.4), P(92, 30), P(14, 30)]), k.turnX(166, quad(6, 0, 14, 30)), slab(k, 24, 194, 82, FLOOR, -24, 24)]) },
      { id: 'swing-plate', role: 'tool', mesh: swung },
      { id: 'pivot', role: 'ram', mesh: mergeMeshes([k.rod('z', -D - 22, o.cutaway ? 6 : D + 22, 5, piv), slab(k, piv.x - 8, 60, piv.x + 8, bot, -D - 30, -D - 20)]) },
      ...(pour > 0 && pour < 1 ? [...stream3d(k, xLine + T, 62, top + 4, 7), ...ladle3d(k, P(xLine + T + 3, 60), -50 - 8 * pour, 0.7 - 0.3 * pour, 0.9)] : []),
    ],
    vectors: [
      ...(squeeze > 0 && squeeze < 1 ? [{ from: k.at(xRam - 74, 128, 0), to: k.at(xRam - 34, 128, 0), kind: 'force' as const, label: 'squeeze' }] : []),
      ...(push > 0 && push < 1 ? [{ from: k.at(620, 76, 0), to: k.at(676, 76, 0), kind: 'velocity' as const, label: 'index' }] : []),
    ],
    labels: [
      label(k.at(xRam - 7, 222, zf), 'Ram with pattern plate'),
      label(k.at(xS + 16, top - 4, o.cutaway ? 6 : D + 22), 'Swinging pattern plate'), // on the pivot, which stays where it is
      label(k.at(700, bot - 12, zf), 'Mould string without flasks'),
      label(k.at(xS - open / 2, 30, o.cutaway ? 0 : 48), 'Sand hopper'),
    ],
    viewDir: V(0.16, 0.36, 0.92),
  };
}
