/** Rolling defects in 3D: two mills side by side, left with the defect, right the sound practice. */
import { carve } from '../../core/carve3d';
import type { Pt } from '../../core/geometry2d';
import { kit3d, type Kit } from '../../core/kit3d';
import { lerp, linspace } from '../../core/numeric';
import { loopBody } from '../../core/machine3d';
import { ringZ, sheetOf, spoke } from '../../core/parts3d';
import { V, label, slab, type Body } from '../../core/pieces3d';
import { mergeMeshes, type SolidPart, type TriangleMesh, type Vec3 } from '../../core/solid3d';
import { P, TAU, hash } from '../../core/tech';
import { fixed, outward } from '../sheetx/tools3d';
import { BITE, MILL, TORN, WAVE, ZIPPER, jawPose, millPose, openingAt, rollForm, waveAt, type Opening } from './bulkRoll';
import { ink } from './ink3d';

const { WR, W, T, slab: H0 } = MILL;
/** Middle of the two mills, floor. Slab and strip go on beyond the view, as in the drawing. */
const [MID, FLOOR] = [106, -76];

interface Setup { bend: number; crown: number; wave?: typeof WAVE; cracks?: readonly Opening[] }

/** One mill: x = rolling direction (towards the viewer), y = across, z = up, from the middle of the strip. */
function mill(p: number, good: boolean, set: Setup): SolidPart[] {
  const { load, travel, turn, front } = millPose(p);
  const cx = good ? MID : -MID;
  const at = (x: number, y: number, z: number): Vec3 => V(cx + y, z, x);
  const box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): TriangleMesh => { const k = kit3d(1, 0, 0, false); return slab(k, cx + y0, -z1, cx + y1, -z0, x0, x1); };
  const form = rollForm(set.bend * load, set.crown);
  const gap = (y: number) => form.axis(y) - form.r(y);

  // rolls: body along the bent axis, necks that follow the slope of its ends, lines that show the turning
  const ys = linspace(-WR, WR, 21);
  const loop = (s: number, y: number, c: number, r: number, n: number) => Array.from({ length: n }, (_, i) => at(r * Math.cos((i * TAU) / n), y, s * c + r * Math.sin((i * TAU) / n)));
  const end = (y: number) => form.axis(WR) - (set.bend * load * 2 * (Math.abs(y) - WR)) / WR;
  const rolls = mergeMeshes([1, -1].map((s) => loopBody(ys.map((y) => loop(s, y, form.axis(y), form.r(y), 56)))));
  const necks = mergeMeshes([1, -1].flatMap((s) => [1, -1].map((t) => loopBody([WR - 1, WR + 21].map((y) => loop(s, t * y, end(y), 10, 28))))));
  const marks = mergeMeshes([1, -1].flatMap((s) => Array.from({ length: 6 }, (_, i) => s * turn + (i * TAU) / 6 + (s > 0 ? 0 : 0.5)).map((a) => outward(loopBody(ys.map((y) => [[-0.035, -0.4], [0.035, -0.4], [0.035, 0.22], [-0.035, 0.22]].map(([d, e]) => at((form.r(y) + e) * Math.cos(a + d), y, s * form.axis(y) + (form.r(y) + e) * Math.sin(a + d)))), true)))));

  // metal: slab, bite and strip in one piece
  const back = MILL.back;
  const half = (x: number, y: number) => (x >= 0 ? gap(y) : x <= -form.r(y) + 0.01 ? H0 : Math.min(H0, form.axis(y) - Math.sqrt(form.r(y) ** 2 - x * x)));
  const rise = set.wave ? waveAt(set.wave, travel) : () => 0;
  const ws = set.wave ? [-1, -0.93, -0.86, -0.78, -0.7, -0.6, -0.5, -0.25, 0, 0.25, 0.5, 0.6, 0.7, 0.78, 0.86, 0.93, 1] : linspace(-1, 1, 9);
  const flatEnd = set.cracks ? Math.min(front, 4) : front;
  const run = (x0: number, x1: number, n: number) => (x1 - x0 > 0.01 ? linspace(x0, x1, n + 1).slice(1) : []);
  const xs = [back, ...run(back, -16, 2), ...run(-16, 0, 10), ...run(0, flatEnd, set.wave ? Math.max(1, Math.round(flatEnd / 3)) : 1)];
  const top = (x: number, w: number, s: 1 | -1) => at(x, w * W, s * half(x, w * W) + rise(x, w));
  const skin = (rows: Vec3[][]) => sheetOf(rows, false);
  const metal = outward(mergeMeshes([
    skin(xs.map((x) => ws.map((w) => top(x, w, 1)))),
    skin(xs.map((x) => [...ws].reverse().map((w) => top(x, w, -1)))),
    ...[1, -1].map((t) => skin(xs.map((x) => (t > 0 ? [top(x, 1, 1), top(x, 1, -1)] : [top(x, -1, -1), top(x, -1, 1)])))),
    skin([ws.map((w) => top(back, w, -1)), ws.map((w) => top(back, w, 1))]),
    skin([ws.map((w) => top(xs[xs.length - 1], w, 1)), ws.map((w) => top(xs[xs.length - 1], w, -1))]),
  ]));

  // strip with real openings: a plate of the drawing plan that gets the thickness of the roll gap
  const plan = kit3d(1, 0, 0, false);
  const thick = (m: TriangleMesh): TriangleMesh => {
    const f = (v: Float32Array, place: boolean) => { const out = new Float32Array(v.length); for (let i = 0; i < v.length; i += 3) { out[i] = v[i + 1] + (place ? cx : 0); out[i + 1] = place ? v[i + 2] * gap(v[i + 1]) : v[i + 2]; out[i + 2] = v[i]; } return out; };
    return { positions: f(m.positions, true), normals: f(m.normals, false), indices: m.indices };
  };
  const open = (set.cracks ?? []).map((c) => openingAt(c, travel, front)).filter((l) => !!l).map((l) => l.map((q) => P(q.x, -q.w * W)));
  const span = (l: readonly Pt[], a: 'x' | 'y') => [Math.min(...l.map((q) => q[a])), Math.max(...l.map((q) => q[a]))];
  const tiles: TriangleMesh[] = [];
  if (set.cracks && front > 4.01) {
    const X = linspace(4, front, Math.max(1, Math.round((front - 4) / 42)) + 1);
    for (let i = 0; i + 1 < X.length; i++) {
      const here = open.filter((l) => { const [a, b] = span(l, 'x'); return b > X[i] && a < X[i + 1]; });
      // rows of points on both edges give the curved surface its steps
      const edge = linspace(-W, W, 9);
      const A = [...edge.map((y) => P(X[i], y)), ...[...edge].reverse().map((y) => P(X[i + 1], y))];
      tiles.push(thick(carve(plan, [A], here, -1, 1)));
    }
  }
  const red = open.map((l) => thick(carve(plan, [l], [], -0.7, 0.35)));

  // lines across the strip that move with it
  const lines = Array.from({ length: 20 }, (_, i) => front - 12 - i * 17).filter((x) => x > 6).map((x) => outward(loopBody(ws.map((w) => [[-0.22, -0.3], [0.22, -0.3], [0.22, 0.08], [-0.22, 0.08]].map(([d, e]) => { const q = top(x + d, w, 1); return V(q.x, q.y + e, q.z); })), true)));
  const cut = (x: number) => open.some((l) => { const [a, b] = span(l, 'x'); return b > x - 1 && a < x + 1; });

  const still = (name: string, build: () => TriangleMesh) => fixed(`mill-${name}-${good}`, false, build);
  const rest = set.wave ? T + 2.4 : set.bend ? T + 1.75 : set.crown ? T - 0.95 : T;
  const rollers = [45, 85, 125, 165, 200];
  const behind = [-62];
  const parts: SolidPart[] = [
    { id: 'rolls', role: 'tool', edges: false, mesh: rolls },
    { id: 'necks', role: 'ram', edges: false, mesh: necks },
    { id: 'marks', role: 'insert', edges: false, mesh: marks },
    { id: 'metal', role: 'work', edges: false, mesh: tiles.length ? mergeMeshes([metal, ...tiles]) : metal },
    ...(lines.length ? [{ id: 'lines', role: 'rubber' as const, edges: false, mesh: mergeMeshes(lines.filter((_, i) => !cut(front - 12 - i * 17))) }].filter((q) => q.mesh.indices.length) : []),
    ...(red.length ? [{ id: 'cracks', role: 'crack' as const, edges: false, mesh: mergeMeshes(red) }] : []),
    { id: 'chocks', role: 'die2', mesh: mergeMeshes([1, -1].flatMap((t) => [1, -1].map((s) => { const c = s * end(WR + 11); return box(-13.4, 13.4, t > 0 ? WR + 6 : -WR - 17, t > 0 ? WR + 17 : -WR - 6, c - 12.5, c + 12.5); }))) },
    { id: 'housing', role: 'die', mesh: still('housing', () => mergeMeshes([1, -1].flatMap((t) => { const [a, b] = t > 0 ? [WR + 5, WR + 18] : [-WR - 18, -WR - 5]; return [box(-32, -14, a, b, FLOOR, 72), box(14, 32, a, b, FLOOR, 72), box(-14, 14, a, b, 56, 72), box(-14, 14, a, b, FLOOR, -56)]; }))) },
    { id: 'screws', role: 'ram', mesh: mergeMeshes([1, -1].map((t) => { const y = t * (WR + 11.5); const z = end(WR + 11) + 12.5; return loopBody([z, 80].map((h) => Array.from({ length: 24 }, (_, i) => at(4.6 * Math.cos((i * TAU) / 24), y + 4.6 * Math.sin((i * TAU) / 24), h)))); })) },
    { id: 'rollers', role: 'ram', edges: false, mesh: still(`rollers-${rest}`, () => mergeMeshes([...rollers.map((x) => [x, -rest - 5, 27] as const), ...behind.map((x) => [x, -H0 - 5, 46] as const)].map(([x, z, l]) => loopBody([-l, l].map((y) => Array.from({ length: 24 }, (_, i) => at(x + 5 * Math.cos((i * TAU) / 24), y, z + 5 * Math.sin((i * TAU) / 24)))))))) },
    { id: 'roller-frame', role: 'frame', mesh: still(`frame-${rest}`, () => mergeMeshes([1, -1].flatMap((t) => { const f = (a: number) => (t > 0 ? [a, a + 4] : [-a - 4, -a]); const [a, b] = f(27); const [c, d] = f(46); return [box(38, 206, a, b, -rest - 9, -rest - 2.5), ...[60, 190].map((x) => box(x - 4, x + 4, a, b, FLOOR, -rest - 9)), box(-72, -40, c, d, -H0 - 9, -H0 - 2.5), ...[-62].map((x) => box(x - 4, x + 4, c, d, FLOOR, -H0 - 9))]; }))) },
  ];
  return parts.map((q) => ({ ...q, id: `${good ? 'good' : 'bad'}-${q.id}` }));
}

function mills(name: string, p: number, titles: [string, string], bad: Setup, mark: { text: string; x: number; y: number; z: number }): Body {
  const k = kit3d(1, 0, 0, false);
  const { travel } = millPose(p);
  return {
    name,
    uncut: true,
    parts: [
      ...mill(p, false, bad), ...mill(p, true, { bend: 0, crown: 0 }),
      { id: 'floor', role: 'frame', mesh: fixed('mill-floor', false, () => slab(k, -MID - 100, -FLOOR, MID + 100, -FLOOR + 8, -84, 212)) },
    ],
    vectors: [
      ...(bad.bend && p < 1 ? [1, -1].map((t) => ({ from: V(-MID + t * (WR + 11.5), 116, 0), to: V(-MID + t * (WR + 11.5), 83, 0), kind: 'force' as const })) : []),
      ...(p < 1 ? [-MID, MID].map((x) => ({ from: V(x + W + 16, 4, 150), to: V(x + W + 16, 4, 200), kind: 'velocity' as const })) : []),
    ],
    labels: [
      label(V(-MID, 28, 20), titles[0]), label(V(MID, 28, 20), titles[1]),
      ...(travel > mark.x + 14 ? [label(V(-MID + mark.y, mark.z, mark.x), mark.text)] : []),
    ],
    viewDir: V(0.12, 0.6, 0.8),
  };
}

export const wavyEdges3d = (p: number): Body => mills('wavy edges, bent and even rolls', p, ['Bent rolls', 'Even roll gap'], { bend: 5, crown: 0, wave: WAVE }, { text: 'Wavy edge', x: 112, y: -W, z: 4 });
export const zipperCracks3d = (p: number): Body => mills('zipper cracks, bent and even rolls', p, ['Bent rolls, low ductility', 'Even roll gap'], { bend: 5, crown: 0, cracks: ZIPPER }, { text: 'Zipper cracks', x: 118, y: 0, z: 4 });
export const edgeCracks3d = (p: number): Body => mills('edge cracks, too much camber and even gap', p, ['Too much camber, low ductility', 'Even roll gap'], { bend: 0, crown: 4, cracks: TORN }, { text: 'Edge cracks', x: 116, y: -W * 0.92, z: 3 });

// ───────────────────────────── alligatoring ─────────────────────────────

const DEEP = 64;
export function alligatoring3d(p: number): Body {
  const { xc, yc, R } = BITE;
  const col = (good: boolean): SolidPart[] => {
    const k: Kit = kit3d(1, good ? -8 : 372, yc, true);
    const { hf, h, deg, head, jaw, x0, open, rag, xs, top, planes, pores } = jawPose(p, !good);
    // both halves of the plate with the mouth between them
    const lip = (s: 1 | -1): Pt[] => xs.filter((x) => jaw > 1 && x >= x0).map((x) => P(x, yc + s * Math.max(0.03, open(x) - rag(x, s > 0 ? 2 : 1))));
    const plate = [...top.map((q) => P(q.x, yc + q.y)), ...lip(-1).reverse(), ...lip(1), ...[...top].reverse().map((q) => P(q.x, yc - q.y))];
    const lines = planes.flatMap(({ x, lag }) => [1, -1].map((t) => linspace(0.02, 1, 9).map((q) => { const X = Math.min(head - 0.5, x - lag * (1 - q * q)); return P(X, yc - t * (open(X) + q * h(X) * 0.985)); })));
    const spots = pores.map((q) => Array.from({ length: 9 }, (_, i) => { const r = 0.75 + 0.5 * hash(i, q.i); return P(q.x + q.a * r * Math.cos((i * TAU) / 9), yc + q.y + q.b * r * Math.sin((i * TAU) / 9)); }));
    const centre = [P(xc, yc - hf - R), P(xc, yc + hf + R)];
    const stands: [number, number][] = [[26, yc + 25], [66, yc + 25], [198, yc + hf]];
    const parts: SolidPart[] = [
      { id: 'plate', role: 'work', edges: false, mesh: carve(k, [plate], [], -DEEP, 0) },
      { id: 'lines', role: 'rubber', edges: false, mesh: ink(k, lines, 0.55, -0.2, 0.25) },
      ...(spots.length ? [{ id: 'pores', role: 'rubber' as const, edges: false, mesh: mergeMeshes(spots.map((l) => carve(k, [l], [], -0.3, 0.45))) }] : []),
      ...(jaw > 2 ? [{ id: 'split', role: 'crack' as const, edges: false, mesh: ink(k, [lip(-1), lip(1)], 1.5, -DEEP - 0.4, 0.6) }] : []),
      { id: 'rolls', role: 'tool', mesh: fixed(`gator-rolls-${good}`, true, () => mergeMeshes(centre.map((c) => ringZ(k, c, 0, R, -DEEP - 6, 0, { seg: 72, cutaway: false })))) },
      { id: 'necks', role: 'ram', mesh: fixed(`gator-necks-${good}`, true, () => mergeMeshes(centre.map((c) => ringZ(k, c, 0, 15, -DEEP - 26, 4, { seg: 36, cutaway: false })))) },
      { id: 'marks', role: 'insert', edges: false, mesh: mergeMeshes(centre.flatMap((c, j) => Array.from({ length: 6 }, (_, i) => spoke(k, c, 22, R - 3, (j ? 1 : -1) * deg + i * 60, i ? 1.4 : 3.4, 0, 0.7)))) },
      { id: 'housing', role: 'die', mesh: fixed(`gator-housing-${good}`, true, () => slab(k, xc - 38, 24, xc + 38, 292, -DEEP - 24, -DEEP - 10)) },
      { id: 'rollers', role: 'ram', edges: false, mesh: fixed(`gator-rollers-${good}`, true, () => mergeMeshes(stands.map(([x, y]) => ringZ(k, P(x, y + 7), 0, 7, -DEEP, 0, { seg: 28, cutaway: false })))) },
      { id: 'roller-posts', role: 'frame', mesh: fixed(`gator-posts-${good}`, true, () => mergeMeshes(stands.flatMap(([x, y]) => [slab(k, x - 5, y + 11, x + 5, 292, -DEEP + 6, -DEEP + 14), slab(k, x - 5, y + 11, x + 5, 292, -14, -6)]))) },
    ];
    return parts.map((q) => ({ ...q, id: `${good ? 'good' : 'bad'}-${q.id}` }));
  };
  const w = kit3d(1, 0, yc, false);
  const [L, G] = [kit3d(1, 372, yc, true), kit3d(1, -8, yc, true)];
  const { jaw, x0, head } = jawPose(p, true);
  return {
    name: 'alligatoring, small and large reduction',
    uncut: true,
    parts: [...col(false), ...col(true), { id: 'floor', role: 'frame', mesh: fixed('gator-floor', true, () => slab(w, -372, 292, 372, 300, -DEEP - 34, 26)) }],
    vectors: p > 0.03 && p < 0.96 ? [L, G].map((k) => ({ from: k.at(18, yc - 40, -DEEP / 2), to: k.at(62, yc - 40, -DEEP / 2), kind: 'velocity' as const })) : [],
    labels: [
      label(L.at(xc, 24, -DEEP), 'Weak centre, small reduction'), label(G.at(xc, 24, -DEEP), 'Sound ingot, larger reduction'),
      label(L.at(48, yc, 0), 'Pores of the ingot'),
      ...(jaw > 40 ? [label(L.at(lerp(x0, head, 0.75), yc + 2, -2), 'Split along the middle')] : []),
    ],
    viewDir: V(0.16, 0.24, 0.95),
  };
}
