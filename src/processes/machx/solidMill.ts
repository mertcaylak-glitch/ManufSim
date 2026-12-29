/** Milling and sawing of the gallery in 3D: end mill, form cutters, straddle and slitting cutters on an arbor, band saw. */
import { arcPts, type Pt } from '../../core/geometry2d';
import { cutterTeeth } from '../../core/cutting';
import { kit3d, type Kit } from '../../core/kit3d';
import { curl } from '../../core/machine3d';
import { clamp, linspace } from '../../core/numeric';
import { BALL, Q, field, many, pipe, planPrism, ringZ, spray } from '../../core/parts3d';
import { V, disc, label, post, slab, type Body } from '../../core/pieces3d';
import { mergeMeshes, translateMesh, twistExtrude, type SolidOptions, type SolidPart } from '../../core/solid3d';
import { DEG, P, TAU, mod } from '../../core/tech';
import { ENDM, SAW, arborFrame, endMillFrame, formMillingFrame, sawingFrame } from './frames';

const vice = (k: Kit, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): SolidPart => ({ id: 'vice', role: 'die', mesh: mergeMeshes([slab(k, x0 - 18, y0, x0, y1, z0, z1), slab(k, x1, y0, x1 + 18, y1, z0, z1)]) });

export function endMillBody(p: number): Body {
  const { y, rc, xa, xb } = ENDM;
  const { x, turns, slot } = endMillFrame(p);
  const [top, floor, bot] = [100, 118, 160];
  const k = kit3d(1, 286, 118, false);
  const hz = 88;
  const at = (q: Pt) => ({ x: q.x, z: q.y - y });
  // plan of the layer that is cut: the block without the slot
  const layer = slot.length ? [{ x: xa, z: -hz }, { x: xb, z: -hz }, { x: xb, z: hz }, { x: xa, z: hz }, ...slot.map(at).reverse()] : [{ x: xa, z: -hz }, { x: xb, z: -hz }, { x: xb, z: hz }, { x: xa, z: hz }];
  // cusps left on the floor by successive teeth
  const marks: ReturnType<typeof pipe>[] = [];
  for (let s = x; s > xa - rc; s -= 13) {
    const q = arcPts(s, 0, rc - 1.5, -1.45, 1.45, 14).filter((v) => v.x >= xa + 0.5);
    if (q.length > 2) marks.push(pipe(k, q.map((v) => Q(v.x, floor - 0.1, v.y)), 0.4, 5));
  }
  const L = 74;
  const sec = cutterTeeth(rc, 0, 4, true, { depth: 0.42, rake: 12 }).outline.map((q) => P(q.x, -q.y));
  const cutter = translateMesh(twistExtrude(sec, { x0: k.Y(floor), x1: k.Y(floor - L), axis: 'y', twist: 1.5, phase: -TAU * turns, slices: 20 }), k.X(x), 0, 0);
  const live = x + rc > xa + 1 && p < 0.995;
  return {
    name: 'end mill cutting a slot',
    uncut: true,
    parts: [
      { id: 'part', role: 'work', mesh: mergeMeshes([slab(k, xa, floor, xb, bot, -hz, hz), planPrism(k, layer, top, floor)]) },
      ...(slot.length ? [{ id: 'floor', role: 'fresh' as const, edges: false, mesh: planPrism(k, slot.map(at), floor - 0.35, floor) }] : []),
      ...(marks.length ? [{ id: 'marks', role: 'ram' as const, edges: false, mesh: mergeMeshes(marks) }] : []),
      { id: 'cutter', role: 'tool', mesh: cutter },
      { id: 'shank', role: 'ram', mesh: mergeMeshes([post(k, x, 0, rc * 0.86, floor - L - 26, floor - L), post(k, x, 0, rc * 1.25, floor - L - 66, floor - L - 18)]) },
      { id: 'jaws', role: 'die', mesh: mergeMeshes([slab(k, xa + 20, floor - 4, xb - 20, bot + 6, hz, hz + 20), slab(k, xa + 20, floor - 4, xb - 20, bot + 6, -hz - 20, -hz)]) },
      { id: 'table', role: 'frame', mesh: slab(k, xa - 60, bot, xb + 60, bot + 18, -hz - 40, hz + 40) },
      ...(live ? [{ id: 'chips', role: 'chip' as const, edges: false, mesh: mergeMeshes([0, 1, 2].map((i) => curl(k.at(x + rc * 0.5 * i - 4, top - 2, -rc + 3 + i), V(0.4 + 0.3 * i, 1, -0.5), turns * 2 + i / 3, { len: 28, r: 4.4, w: 2 }))) }] : []),
    ],
    vectors: [
      { from: k.at(x + rc + 16, top - 30, 0), to: k.at(x + rc + 58, top - 30, 0), kind: 'velocity' },
      ...(live ? [{ from: k.at(x + 6, top - 8, rc + 46), to: k.at(x + 6, top - 8, rc + 6), kind: 'force' as const }] : []),
    ],
    labels: [
      label(k.at(x + rc * 0.6, floor - L + 16, rc * 0.75), 'End mill, 4 teeth'),
      ...(x > xa + 90 ? [label(k.at(xa + 24, floor, 0), 'Slot width = cutter diameter')] : []),
    ],
    viewDir: V(-0.3, 0.62, 0.72),
  };
}

/** Upper edge of the part under a cutter of the radius r about (x, yC): cut, being cut, not cut yet. */
const cutLine = (x: number, yC: number, r: number, top: number, low: number) => (q: number) => {
  if (q <= x) return low;
  const s = r * r - (q - x) ** 2;
  return s <= 0 ? top : Math.max(top, Math.min(low, yC + Math.sqrt(s)));
};

export function formMillingBody(p: number): Body {
  const { xa, xb, top, r, d, yC, A, x, turns } = formMillingFrame(p);
  const k = kit3d(1, 300, 190, false);
  const hz = 44;
  const half = 30; // half width of the cutter
  const convex = (u: number) => Math.sqrt(Math.max(0, 1 - u * u));
  const concave = (u: number) => 1 - 0.92 * Math.sqrt(Math.max(0, 1 - (u * 1.02) ** 2));
  const angle = (u: number) => 1 - Math.abs(u);
  const us = linspace(-1, 1, 25);
  const zs = [-hz, ...us.map((u) => u * half), hz];
  // stations along the feed: dense where the cutter stands
  const xs = [...new Set([xa, xb, ...linspace(clamp(x, xa, xb), clamp(x + A, xa, xb), 26)].map((v) => Math.round(v * 1e4) / 1e4))].sort((a, b) => a - b);
  const y = (q: number, z: number) => {
    const u = z / half;
    if (Math.abs(u) >= 1) return top;
    const e = convex(u) * d;
    return cutLine(x, yC, r - d + e, top, top + e)(q);
  };
  const sec = cutterTeeth(r, 0, 10, false).outline.map((q) => P(q.x, -q.y));
  const cutter = translateMesh(twistExtrude(sec, { x0: -half, x1: half, axis: 'z', twist: 0, phase: TAU * turns, slices: 24, scaleAt: (u) => (r - d + convex(2 * u - 1) * d) / r }), k.X(x), k.Y(yC), 0);
  const c = P(x, yC);
  const live = x + A > xa + 1 && p < 0.995;
  // three cutters over the grooves they leave, seen along the feed
  const [y0, zf] = [206, 30];
  const demo = (cx: number, prof: (u: number) => number) => {
    const ax = y0 + d - r - 16;
    const e = us.map((u) => P(cx + u * 30, y0 + prof(u) * d));
    return {
      block: k.plate([P(cx - 44, y0), P(cx - 30, y0), ...e, P(cx + 30, y0), P(cx + 44, y0), P(cx + 44, 276), P(cx - 44, 276)], -zf, zf),
      cutter: k.turnX(ax, [P(cx - 30, 0), ...us.map((u) => P(cx + u * 30, r - d + prof(u) * d)), P(cx + 30, 0)], 56),
      arbor: mergeMeshes([k.turnX(ax, disc(cx - 46, cx + 46, 9), 32), k.turnX(ax, disc(cx - 38, cx + 38, 15), 32)]),
    };
  };
  const demos = [demo(512, convex), demo(620, concave), demo(728, angle)];
  return {
    name: 'form milling',
    uncut: true,
    parts: [
      { id: 'part', role: 'work', edges: false, mesh: field(k, xs, zs, y, 276) },
      { id: 'cutter', role: 'tool', mesh: cutter },
      { id: 'arbor', role: 'ram', mesh: mergeMeshes([ringZ(k, c, 0, 14, -hz - 60, hz + 24), ringZ(k, c, 0, 24, half, half + 12), ringZ(k, c, 0, 24, -half - 12, -half)]) },
      { id: 'head', role: 'frame', mesh: mergeMeshes([ringZ(k, c, 0, 34, -hz - 60, -hz - 26)]) },
      { id: 'table', role: 'frame', mesh: mergeMeshes([slab(k, 26, 276, 448, 294, -hz - 30, hz + 30), slab(k, 456, 276, 784, 294, -hz, hz)]) },
      vice(k, xa, xb, 246, 276, -hz - 6, hz + 6),
      { id: 'grooves', role: 'work', mesh: mergeMeshes(demos.map((q) => q.block)) },
      { id: 'form-cutters', role: 'tool', mesh: mergeMeshes(demos.map((q) => q.cutter)) },
      { id: 'arbors', role: 'ram', mesh: mergeMeshes(demos.map((q) => q.arbor)) },
      ...(live ? [{ id: 'chips', role: 'chip' as const, edges: false, mesh: mergeMeshes([-0.45, 0, 0.45].map((u, i) => curl(k.at(Math.min(xb, x + A) + 3, top - 3, u * half), V(0.9, 0.8 + 0.2 * i, u), turns * 3 + i / 3, { len: 24, r: 4.2, w: 2 }))) }] : []),
    ],
    vectors: [{ from: k.at(x - 18, yC - r - 18, 0), to: k.at(x + 28, yC - r - 18, 0), kind: 'velocity' }],
    labels: [
      ...(x > xa + 60 ? [label(k.at(xa + 10, top + d, 0), 'Groove with the shape of the tooth')] : []),
      label(k.at(512, 268, zf), 'Convex cutter'), label(k.at(620, 268, zf), 'Concave cutter'), label(k.at(766, 250, zf), 'Double angle'),
    ],
    viewDir: V(-0.3, 0.42, 0.86),
  };
}

export function arborBody(kind: 'straddle' | 'slit') {
  return (p: number, o: SolidOptions): Body => {
    const { r, d, xa, xb, top, yC, A, x, turns, deg, nT, hw, cutters, collars, finished } = arborFrame(p, kind);
    const slit = kind === 'slit';
    const half = slit && o.cutaway;
    const w = kit3d(1, 236, 190, false);
    const out = hw + 14;
    const bot = 274;
    const line = cutLine(x, yC, r, top, top + d);
    const xs = [...new Set([xa, xb, ...linspace(clamp(x, xa, xb), clamp(x + A, xa, xb), 30)].map((v) => Math.round(v * 1e4) / 1e4))].sort((a, b) => a - b);
    const surf = xs.map((q) => P(q, line(q)));
    // the step where the cutter leaves no material behind it
    const strip = (z0: number, z1: number) => w.plate([...surf, P(xb, bot), P(xa, bot)], z0, z1);
    const block = (z0: number, z1: number) => slab(w, xa, top, xb, bot, z0, z1);
    const front = half ? 0 : 1;
    const work = slit ? [block(-out, -finished), strip(-finished, finished * front), ...(half ? [] : [block(finished, out)])] : [block(-finished, finished), strip(-out, -finished), strip(finished, out)];
    const sec = cutterTeeth(r, deg, nT, false).outline.map((q) => P(x + q.x, yC + q.y));
    const c = P(x, yC);
    const disk = (z0: number, wd: number) => {
      const z1 = half ? Math.min(0, z0 + wd) : z0 + wd;
      return z1 - z0 > 0.1 ? w.plate(sec, z0, z1) : undefined;
    };
    const live = x + A > xa + 1 && x < xb && p < 0.995;
    const arborEnd = 150;
    return {
      name: slit ? 'slitting saw on the arbor' : 'straddle milling with two side cutters',
      ...(slit ? {} : { uncut: true }),
      parts: [
        { id: 'part', role: 'work', mesh: mergeMeshes(work) },
        { id: 'cutters', role: 'tool', mesh: mergeMeshes(cutters.flatMap(([z0, wd]) => disk(z0, wd) ?? [])) },
        { id: 'collars', role: 'frame', mesh: mergeMeshes(collars.flatMap(([z0, wd, h]) => { const z1 = half ? Math.min(0, z0 + wd) : z0 + wd; return z1 > z0 ? [ringZ(w, c, 0, h, z0, z1)] : []; })) },
        { id: 'arbor', role: 'ram', mesh: mergeMeshes([ringZ(w, c, 0, 10, -arborEnd, half ? 1 : 118), ringZ(w, c, 0, 5, half ? 0 : 118, half ? 1.4 : 122)]) },
        { id: 'support', role: 'frame', mesh: mergeMeshes([ringZ(w, c, 0, 32, -arborEnd - 12, -108), ...(half ? [] : [ringZ(w, c, 0, 22, 92, 112), slab(w, x - 13, yC - r - 12, x + 13, yC, 94, 110), slab(w, x - 22, yC - r - 36, x + 22, yC - r - 10, -arborEnd - 12, 112)])]) },
        { id: 'key', role: 'insert', edges: false, mesh: mergeMeshes(cutters.flatMap(([z0, wd]) => { const z1 = half ? Math.min(0, z0 + wd) : z0 + wd; return [w.plate(arcSpoke(c, r * 0.42, r * 0.7, deg, 2.4), z1, z1 + 0.6)]; })) },
        vice(w, xa, xb, 246, bot, -out - 4, half ? 0 : out + 4),
        { id: 'table', role: 'frame', mesh: slab(w, 30, bot, 442, bot + 18, -out - 34, half ? 0 : out + 34) },
        ...(live ? [{ id: 'chips', role: 'chip' as const, edges: false, mesh: mergeMeshes(cutters.flatMap(([z0, wd], j) => [0, 1].map((i) => curl(w.at(Math.min(xb, x + A) + 3, top - 3, half ? -2 : z0 + wd * (0.3 + 0.4 * i)), V(0.8, 0.8 + 0.3 * i, 0.3 * (i ? 1 : -1)), turns * 3 + (i + j) / 3, { len: slit ? 18 : 24, r: slit ? 2.6 : 4, w: slit ? 1.3 : 2 })))) }] : []),
      ],
      vectors: [{ from: w.at(x - 10, yC - r - (half ? 18 : 56), 0), to: w.at(x + 36, yC - r - (half ? 18 : 56), 0), kind: 'velocity' }],
      labels: slit
        ? [label(w.at(x - r * 0.5, yC - r * 0.6, half ? 0 : 4), 'Slitting saw'), ...(x > xa + 70 ? [label(w.at(xa + 14, top + d - 6, 0), 'Narrow slot')] : []), ...(half ? [] : [label(w.at(x, yC - 20, 13), 'Collars')])]
        : [label(w.at(x + 10, yC - 17, 0), 'Spacer sets the distance'), label(w.at(x - r * 0.6, yC - r * 0.5, 72), 'Side cutters'), ...(x > xa + 60 ? [label(w.at(xa + 18, top + d * 0.6, finished), 'Two parallel faces')] : [])],
      viewDir: slit ? V(-0.34, 0.36, 0.87) : V(-0.42, 0.5, 0.76),
    };
  };
}
const arcSpoke = (c: Pt, r0: number, r1: number, deg: number, w: number): Pt[] => {
  const [cs, sn] = [Math.cos(deg * DEG), Math.sin(deg * DEG)];
  const at = (r: number, s: number) => P(c.x + r * cs - s * sn, c.y + r * sn + s * cs);
  return [at(r0, -w / 2), at(r1, -w / 2), at(r1, w / 2), at(r0, w / 2)];
};

export function sawingBody(p: number, o: SolidOptions): Body {
  const { c, r, pitch } = SAW;
  const { y, v, band, chord, cutPts } = sawingFrame(p);
  const k = kit3d(1, c.x, 170, false);
  const kerf = 2.7; // half width of the kerf (drawn enlarged)
  const [zb, zf] = [-120, o.cutaway ? -kerf : 76];
  const full = arcPts(c.x, c.y, r, 0, TAU, 72).slice(0, -1);
  // metal that still joins both sides: below the tooth tips
  const t = clamp((y - c.y) / r, -1, 1);
  const joint = t >= 1 ? [] : t <= -1 ? full : arcPts(c.x, c.y, r, Math.asin(t), Math.PI - Math.asin(t), 48);
  const [xa, xb] = [c.x - r - 74, c.x + r + 74];
  const x0 = xa - mod(v, pitch);
  const teeth = [-1, 0, 1].map((set) => mergeMeshes(Array.from({ length: Math.ceil((xb - xa) / pitch) + 1 }, (_, i) => i).filter((i) => ((i + Math.floor(v / pitch)) % 3 + 3) % 3 === set + 1).map((i) => {
    const q = x0 + i * pitch;
    return q < xa + 1 || q + pitch * 0.62 > xb ? undefined : k.plate([P(q, y - 7), P(q + pitch * 0.18, y), P(q + pitch * 0.3, y - 6.5), P(q + pitch * 0.6, y - 7)], set * 1.3 - 1.1, set * 1.3 + 1.1);
  }).flatMap((m) => m ?? [])));
  const beam = y - 226;
  const arm = (s: 1 | -1) => { const q = s < 0 ? xa - 44 : xb - 4; return slab(k, q, beam, q + 48, y + 14, -26, 22); };
  const guide = (q: number) => mergeMeshes([slab(k, q, y - band - 16, q + 18, y - 9, 1.4, 12), slab(k, q, y - band - 16, q + 18, y - 9, -12, -1.4)]);
  const floor = 306;
  return {
    name: 'band sawing a round bar',
    parts: [
      { id: 'bar', role: 'work', mesh: k.plate(full, zb, -kerf) },
      ...(o.cutaway ? [] : [{ id: 'bar-front', role: 'work' as const, mesh: k.plate(full, kerf, zf) }]),
      ...(joint.length > 2 ? [{ id: 'joint', role: 'work' as const, edges: false, mesh: k.plate(joint, -kerf, o.cutaway ? 0 : kerf) }] : []),
      ...(cutPts.length > 2 ? [{ id: 'cut', role: 'fresh' as const, edges: false, mesh: k.plate(cutPts, -kerf, -kerf + 0.3) }] : []),
      { id: 'band', role: 'tool', mesh: slab(k, xa, y - band, xb, y - 6.9, -1.1, 1.1) },
      { id: 'teeth', role: 'insert', edges: false, mesh: mergeMeshes(teeth) },
      { id: 'guides', role: 'brass', mesh: mergeMeshes([guide(c.x - r - 40), guide(c.x + r + 22)]) },
      { id: 'saw-frame', role: 'frame', mesh: mergeMeshes([arm(-1), arm(1), slab(k, xa - 44, beam - 30, xb + 44, beam, -26, 22)]) },
      { id: 'jaws', role: 'die', mesh: mergeMeshes([slab(k, c.x - r - 24, c.y - 30, c.x - r, floor, zb + 6, -20), slab(k, c.x + r, c.y - 30, c.x + r + 24, floor, zb + 6, -20)]) },
      { id: 'bed', role: 'frame', mesh: mergeMeshes([slab(k, xa - 50, floor, xb + 50, floor + 16, zb - 10, 90), slab(k, c.x - 40, c.y + r, c.x + 40, floor, zb + 10, -30)]) },
      ...(chord > 4 ? [many('chips', 'chip', BALL, spray(k, Q(c.x - chord / 2 - 2, y, 0), Q(-0.7, 0.7, 0.2), p * 40, { n: 26, reach: 46, fall: 70, size: 2, spread: 0.35, floor }))] : []),
    ],
    vectors: [
      { from: k.at(c.x + 40, y - band - 12, 0), to: k.at(c.x - 10, y - band - 12, 0), kind: 'velocity', label: 'v' },
      { from: k.at(c.x, beam - 78, 0), to: k.at(c.x, beam - 36, 0), kind: 'force' },
    ],
    labels: [
      label(k.at(c.x - r - 31, y - band - 10, 12), 'Band guides'),
      label(k.at(xb - 60, y - 10, 1), 'Saw band, teeth set to both sides'),
      ...(p > 0.45 ? [label(k.at(c.x + 20, c.y - r * 0.6, o.cutaway ? -kerf : zf), o.cutaway ? 'Sawn face' : 'Bar')] : []),
    ],
    viewDir: V(-0.42, 0.36, 0.83),
  };
}
