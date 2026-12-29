/** Hole making of the gallery in 3D: counterbore, countersink, step, centre and gun drill, reamer and tap. */
import type { Pt } from '../../core/geometry2d';
import { cutterTeeth } from '../../core/cutting';
import { flip, kit3d, type Kit } from '../../core/kit3d';
import { curl, fluteSection, helixSkin, loopBody } from '../../core/machine3d';
import { DEG, clamp, lerp, linspace } from '../../core/numeric';
import { BALL, Q, STREAK, carried, many, polar } from '../../core/parts3d';
import { V, label, quad, type Body } from '../../core/pieces3d';
import { mergeMeshes, translateMesh, twistExtrude, type SolidOptions, type TriangleMesh } from '../../core/solid3d';
import { P, TAU } from '../../core/tech';
import { TAP, holeVariant, holeVariantsFrame, reamingFrame, tapFrame, tapTl, tri } from './frames';

/** Fluted tool from its tip upwards: pieces with the lengths and radii given, one helix through all of them (clockwise from above). */
function fluted(k: Kit, x: number, yTip: number, unit: readonly Pt[], pieces: readonly { h: number; r0: number; r1: number }[], turns: number, lead: number): TriangleMesh {
  let y = 0;
  return translateMesh(mergeMeshes(pieces.map(({ h, r0, r1 }) => {
    const r = Math.max(r0, r1);
    const m = twistExtrude(unit.map((q) => P(q.x * r * k.u, q.y * r * k.u)), { x0: k.Y(yTip - y), x1: k.Y(yTip - y - h), axis: 'y', twist: (TAU * h) / lead, phase: (TAU * y) / lead - TAU * turns, slices: Math.max(r0 === r1 ? 2 : 6, Math.ceil((h / lead) * 26)), scaleAt: (u) => lerp(r0, r1, u) / r });
    y += h;
    return m;
  })), k.X(x), 0, 0);
}
const teeth = (n: number, depth = 0.34): Pt[] => cutterTeeth(1, 0, n, true, { depth, rake: 8 }).outline.map((q) => P(q.x, -q.y));
/** Gun drill: round shank with a straight V flute of 110°. */
const gun = (): Pt[] => [P(0.12, 0.08), ...linspace(35, 325, 30).map((a) => P(Math.cos(a * DEG), Math.sin(a * DEG)))];

export function holeVariantsBody(p: number, o: SolidOptions): Body {
  const { f, back, turns, top, bot, xs } = holeVariantsFrame(p);
  const k = kit3d(1, 380, 190, o.cutaway);
  const w = kit3d(1, 380, 190, false);
  const R = 50;
  const list = xs.map((x, i) => ({ x, i, ...holeVariant(i, x, f, back) }));
  const part = ({ x, i, hole }: (typeof list)[number]) => {
    const right = hole.filter((q) => q.x >= x - 1e-6).map((q) => P(q.x - x, q.y));
    if (!right.length) return k.turn(x, quad(0, top, R, bot), 64);
    const end = i < 2 ? [P(R, bot)] : [P(0, right[right.length - 1].y), P(0, bot), P(R, bot)];
    return k.turn(x, [...right, ...end, P(R, top)], 64);
  };
  const y = list.map((q) => q.y);
  const shank = (i: number, a: number, b: number, r: number) => w.rod('y', a, b, r, { x: xs[i] });
  const live = p > 0.03 && p < 0.62;
  const chips = [0, 2].map((i) => curl(w.at(xs[i] + (i ? 14 : 18), top - 2, 4), V(0.8, 1, 0.5), turns, { len: 34, r: 4.5, w: 2 }));
  return {
    name: 'five drilling variants',
    parts: [
      { id: 'parts', role: 'work', mesh: mergeMeshes(list.map(part)) },
      { id: 'table', role: 'frame', mesh: k.box(20, bot, 740, bot + 16, 66) },
      { id: 'counterbore', role: 'tool', edges: false, mesh: mergeMeshes([fluted(w, xs[0], y[0], teeth(4), [{ h: 60, r0: 21, r1: 21 }], turns, 190), shank(0, y[0], y[0] + 26, 9.5)]) },
      { id: 'countersink', role: 'tool', edges: false, mesh: fluted(w, xs[1], y[1], teeth(3, 0.42), [{ h: 30, r0: 0.4, r1: 30 }, { h: 30, r0: 30, r1: 30 }], 0.35 * turns, 1e6) },
      { id: 'step-drill', role: 'tool', edges: false, mesh: fluted(w, xs[2], y[2], fluteSection(), [{ h: 7, r0: 0.2, r1: 11 }, { h: 39, r0: 11, r1: 11 }, { h: 4, r0: 11, r1: 18 }, { h: 90, r0: 18, r1: 18 }], turns, 96) },
      { id: 'centre-drill', role: 'tool', edges: false, mesh: fluted(w, xs[3], y[3], fluteSection(), [{ h: 3, r0: 0.2, r1: 5 }, { h: 11, r0: 5, r1: 5 }, { h: 26, r0: 5, r1: 20 }, { h: 14, r0: 20, r1: 20 }], turns, 150) },
      { id: 'gun-drill', role: 'tool', edges: false, mesh: fluted(w, xs[4], y[4], gun(), [{ h: 6, r0: 5, r1: 10.5 }, { h: 146, r0: 10.5, r1: 10.5 }], turns, 1e6) },
      {
        id: 'shanks', role: 'ram', mesh: mergeMeshes([
          shank(0, y[0] - 130, y[0] - 60, 11), shank(1, y[1] - 130, y[1] - 60, 11), shank(2, y[2] - 176, y[2] - 140, 18), shank(3, y[3] - 100, y[3] - 54, 20), shank(4, y[4] - 190, y[4] - 152, 17),
        ]),
      },
      ...(live ? [{ id: 'chips', role: 'chip' as const, edges: false, mesh: mergeMeshes(chips) }] : []),
      // coolant comes down through the shank and washes the chips up along the flute
      ...(live ? [
        many('coolant', 'fluid', STREAK, carried(w, [Q(xs[4] + 5, y[4] - 5, 4.5), Q(xs[4] + 5, top - 8, 4.5), Q(xs[4] + 24, top - 30, 12), Q(xs[4] + 40, top - 10, 18)], p * 1500, 20, 4.4, { spread: 2 }), 0.85),
        many('gun-chips', 'chip', BALL, carried(w, [Q(xs[4] + 5, y[4] - 5, 4.5), Q(xs[4] + 5, top - 8, 4.5), Q(xs[4] + 24, top - 30, 12), Q(xs[4] + 40, top - 10, 18)], p * 1200, 14, 1.6, { spread: 2.5, seed: 4 })),
      ] : []),
    ],
    labels: ['Counterboring', 'Countersinking', 'Step drilling', 'Centre drilling', 'Gun drilling'].map((t, i) => label(k.at(xs[i], bot - 10, o.cutaway ? 0 : R), t)),
    viewDir: V(-0.1, 0.34, 0.93),
  };
}

export function reamingBody(p: number, o: SolidOptions): Body {
  const { cx, top, bot, r0, r1, yT, cut, turns, ch } = reamingFrame(p);
  const k = kit3d(1, cx, 180, o.cutaway);
  const w = kit3d(1, cx, 180, false);
  const R = 118;
  const e = 0.9; // the reamed skin
  const c = Math.max(top, cut - ch);
  // feed marks of the drill on the wall that is still to be cut
  const drilled = (a: number) => linspace(a, bot, Math.max(2, Math.round((bot - a) / 1.6))).map((y) => P(r0 + 1.1 * Math.sin(y * 1.05), y));
  const through = cut >= bot;
  const wall = cut <= top + 0.1 ? drilled(top) : [P(r1 + e, top), P(r1 + e, through ? bot : c), ...(through ? [] : [P(r1, c), P(r0, cut), ...drilled(cut).slice(1)])];
  const cols = 96;
  const section = (r: number) => Array.from({ length: cols }, (_, j) => {
    const a = (TAU * j) / cols;
    const d = Math.abs(((((a * 6) / TAU) % 1) + 1) % 1 - 0.5) * 2; // 1 on the land, 0 in the flute
    return { a, r: r * (d > 0.5 ? 1 : 0.78 + 0.22 * (d / 0.5) ** 1.6) };
  });
  const row = (y: number, r: number, twist: number) => section(r).map((q) => w.at(cx + q.r * Math.cos(q.a + twist + TAU * turns), y, q.r * Math.sin(q.a + twist + TAU * turns)));
  // slight left-hand helix: pushes the chips ahead and does not pull the reamer in
  const L = 176;
  const helix = 0.5;
  const rows = [row(yT, r0 - 1, 0), row(yT - ch, r1 - 0.25, (helix * ch) / L), ...linspace(ch, L, 9).slice(1).map((s) => row(yT - s, r1 - 0.25, (helix * s) / L))];
  const live = p > 0.02 && cut < bot;
  return {
    name: 'machine reamer in a drilled hole',
    parts: [
      { id: 'part', role: 'work', mesh: k.turn(cx, [...wall, P(R, bot), P(R, top)], 96) },
      ...(c > top + 0.5 ? [{ id: 'reamed', role: 'fresh' as const, mesh: k.turn(cx, quad(r1, top, r1 + e, through ? bot : c), 96) }] : []),
      { id: 'reamer', role: 'tool', edges: false, mesh: loopBody(rows, true) },
      { id: 'edges', role: 'insert', edges: false, mesh: mergeMeshes([0, 1, 2, 3, 4, 5].map((i) => {
        const a = ((i + 0.98) * TAU) / 6 + TAU * turns;
        const at = (r: number, y: number, t: number) => w.at(cx + r * Math.cos(a) - t * Math.sin(a), y, r * Math.sin(a) + t * Math.cos(a));
        return loopBody([[at(r0 - 6, yT - 0.2, -1.6), at(r0 - 6, yT - 0.2, 1.6), at(r0 - 0.6, yT - 0.2, 1.6), at(r0 - 0.6, yT - 0.2, -1.6)], [at(r1 - 6, yT - ch, -1.6), at(r1 - 6, yT - ch, 1.6), at(r1 + 0.1, yT - ch, 1.6), at(r1 + 0.1, yT - ch, -1.6)]], true);
      })) },
      { id: 'shank', role: 'ram', mesh: mergeMeshes([w.turn(cx, [P(0, yT - L), P(26, yT - L), P(26, yT - L - 20), P(22, yT - L - 26), P(22, yT - L - 54), P(0, yT - L - 54)], 48), w.turn(cx, [P(0, yT - L - 30), P(44, yT - L - 30), P(44, yT - L - 74), P(30, yT - L - 86), P(0, yT - L - 86)], 48)]) },
      { id: 'base', role: 'frame', mesh: k.turn(cx, [P(60, bot), P(R + 26, bot), P(R + 26, bot + 14), P(60, bot + 14)], 72) },
      ...(live ? [{ id: 'chips', role: 'chip' as const, edges: false, mesh: mergeMeshes([0, 1, 2].map((i) => { const q = polar(P(0, 0), 25, i * 120 + 360 * turns); return curl(w.at(cx + q.x, Math.min(yT + 1, bot + 4), q.y), V(q.x / 60, -1, q.y / 60), turns + i / 3, { len: 20, r: 2.6, w: 1 }); })) }] : []),
    ],
    vectors: [{ from: w.at(cx + 66, yT - L - 70, 0), to: w.at(cx + 66, yT - L - 30, 0), kind: 'velocity', label: p > 0.86 ? undefined : 'f ≈ 2–3 × drilling feed' }].map((v) => (p > 0.86 ? { ...v, from: v.to, to: v.from } : v)) as Body['vectors'],
    labels: [
      ...(c > top + 14 ? [label(k.at(cx + r1, (top + c) / 2 + 4, o.cutaway ? 0 : 0), 'Reamed wall')] : []),
      ...(cut < bot - 14 ? [label(k.at(cx + r0, bot - 10, 0), 'Drilled wall (feed marks)')] : []),
      label(w.at(cx - r1 * 0.7, yT - 60, r1 * 0.7), '6 flutes, straight or left-hand helix'),
    ],
    viewDir: V(0.3, 0.34, 0.89),
  };
}

export function tappingBody(p: number, o: SolidOptions): Body {
  const { cx, top, holeDepth, rm, rM, pitch } = TAP;
  const f = tapFrame(p);
  const k = kit3d(1, cx, 180, o.cutaway);
  const w = kit3d(1, cx, 180, false);
  const yT = top + f.z;
  const bot = top + holeDepth;
  const entry = 3 * pitch; // chamfered threads
  // right-hand thread: the groove runs down as it goes round clockwise (seen from above)
  const wallR = (d: number, a: number) => (d > f.zCut ? rm : rm + (rM - rm) * tri(d / pitch - a / TAU) * clamp((f.zCut - d) / entry, 0, 1));
  const [a0, a1] = o.cutaway ? [Math.PI, TAU] : [0, TAU];
  const cols = o.cutaway ? 40 : 80;
  const at = (d: number, r: number, a: number) => {
    const z = r * Math.sin(a);
    return w.at(cx + r * Math.cos(a), top + d, Math.abs(z) < 1e-9 ? 0 : z);
  };
  let wall = mergeMeshes([
    helixSkin({ len: holeDepth, pitch, hand: 1, per: 6, a0, a1, cols, r: wallR, at }),
    // cone of the tap drill
    loopCone(linspace(a0, a1, cols + 1).map((a) => at(holeDepth, rm, a)), w.at(cx, bot + 16, 0)),
  ]);
  // the wall looks at the axis
  let s = 0;
  for (let i = 0; i < wall.positions.length; i += 3) s += (wall.positions[i] - k.X(cx)) * wall.normals[i] + wall.positions[i + 2] * wall.normals[i + 2];
  if (s > 0) wall = flip(wall);
  const side = (a: number) => {
    const n = Math.ceil((holeDepth / pitch) * 12);
    return Array.from({ length: n + 1 }, (_, i) => { const d = (holeDepth * i) / n; return P(cx + Math.cos(a) * wallR(d, a), top + d); });
  };
  const cuts = [[...side(Math.PI), P(cx, bot + 16), ...side(TAU).reverse()]];
  const lid = linspace(a0, a1, cols + 1).map((a) => P(cx + wallR(0, a) * Math.cos(a), wallR(0, a) * Math.sin(a)));
  const back = tapTl.u(p, 'reverse') > 0;
  // the tap in its own frame: distance e from the tip, angle φ; it turns clockwise by one turn per pitch
  const L = 142;
  const tapR = (e: number, a: number) => {
    const thread = rm - 2 + (rM - rm + 1.6) * tri(e / pitch + a / TAU) * clamp(e / entry, 0, 1);
    const q = Math.abs(((((a * 4) / TAU) % 1) + 1) % 1 - 0.5) * 2; // 0 in the middle of a flute
    return q < 0.62 ? Math.min(thread, 13 + 13 * (q / 0.62) ** 2) : thread;
  };
  const turn = TAU * f.turns;
  const tap = helixSkin({ len: L, pitch, hand: -1, per: 6, a0: 0, a1: TAU, cols: 80, r: tapR, at: (e, r, a) => w.at(cx + r * Math.cos(a + turn), yT - e, r * Math.sin(a + turn)), caps: true });
  const yS = yT - L;
  const square = Array.from({ length: 4 }, (_, i) => { const q = polar(P(0, 0), 21, i * 90 + 45 + 360 * f.turns); return { x: q.x, z: q.y }; });
  const box4 = (y: number) => square.map((q) => w.at(cx + q.x, y, q.z));
  const live = p > 0.03 && !back;
  return {
    name: 'machine tapping of a blind hole',
    parts: [
      { id: 'part', role: 'work', mesh: k.block(cx - 112, top, cx + 112, bot + 40, 84, { cuts, shells: [wall], open: { top: [lid] } }) },
      { id: 'base', role: 'frame', mesh: k.box(cx - 140, bot + 40, cx + 140, bot + 54, 108) },
      { id: 'tap', role: 'tool', edges: false, mesh: tap },
      { id: 'shank', role: 'ram', mesh: mergeMeshes([w.turn(cx, quad(0, yS - 34, 19, yS), 48), loopBody([box4(yS - 34), box4(yS - 56)], true)]) },
      { id: 'holder', role: 'frame', mesh: w.turn(cx, [P(0, yS - 46), P(40, yS - 46), P(40, yS - 86), P(26, yS - 98), P(0, yS - 98)], 56) },
      ...(live ? [{ id: 'chips', role: 'chip' as const, edges: false, mesh: mergeMeshes([0, 1, 2, 3].map((i) => { const q = polar(P(0, 0), 24, i * 90 + 45 + 360 * f.turns); return curl(w.at(cx + q.x, yT - 20, q.y), V(q.x * 0.002, 1, q.y * 0.002), i / 4 + f.turns * 0.2, { len: Math.min(74, 10 + f.z * 0.6), r: 4, w: 1.8 }); })) }] : []),
    ],
    vectors: [{ from: w.at(cx + 62, back ? yS - 40 : yS - 90, 0), to: w.at(cx + 62, back ? yS - 90 : yS - 40, 0), kind: 'velocity' }],
    labels: [
      ...(f.zCut > 30 ? [label(k.at(cx + rM, top + f.zCut * 0.45, 0), 'Cut thread, one pitch per turn')] : []),
      ...(o.cutaway ? [label(k.at(cx - rm, bot - 6, 0), 'Tap drill ≈ D − p')] : []),
      label(w.at(cx + 18, yT - L + 24, 24), 'Tap with four flutes'),
    ],
    viewDir: V(0.3, 0.34, 0.89),
  };
}

/** Cone from an open or closed rim to its point. */
function loopCone(rim: { x: number; y: number; z: number }[], c: { x: number; y: number; z: number }): TriangleMesh {
  const pos: number[] = [];
  const nrm: number[] = [];
  for (let i = 0; i + 1 < rim.length; i++) {
    const [a, b] = [rim[i], rim[i + 1]];
    const [p, q] = [V(b.x - a.x, b.y - a.y, b.z - a.z), V(c.x - a.x, c.y - a.y, c.z - a.z)];
    const m = [p.y * q.z - p.z * q.y, p.z * q.x - p.x * q.z, p.x * q.y - p.y * q.x];
    const l = Math.hypot(...m) || 1;
    for (const w of [a, b, c]) { pos.push(w.x, w.y, w.z); nrm.push(m[0] / l, m[1] / l, m[2] / l); }
  }
  return { positions: new Float32Array(pos), normals: new Float32Array(nrm), indices: new Uint32Array(pos.length / 3).map((_, i) => i) };
}
