/** Extrusion defects. The metal flow is calculated (scripts/sim), the cracks are drawn on it. */
import type { Pt } from '../../core/geometry2d';
import { clamp, lerp } from '../../core/numeric';
import { rect, type Fill, type Scene, type Shape } from '../../core/shapes';
import { P, axis, box, circ, clipTo, hash, inset, lead, line, poly, txt, vec } from '../../core/tech';
import burst from '../flow/data/c_burst.json';
import flat from '../flow/data/c_sound.json';
import pipeFlow from '../flow/data/x_pipe.json';
import soundFlow from '../flow/data/x_sound.json';
import { linesAt, pieces, type FlowFile } from '../flow/material';
import { CH, pair, ramp, smooth, voidAt } from './parts';

export const EY = 158;
const FIELD = rect(6, 48, 356, 224);
const captions = (a: string, b: string): Shape[] => [txt(184, 418, a), txt(184, 433, b, 'middle', 'note')];

export interface State {
  f: FlowFile;
  L: Pt[][];
  /** Ram face, end of the die land, front edge of the product. */
  ram: number;
  exit: number;
  front: number;
  /** Outline of the metal, upper half from the ram to the axis at the front. */
  top: Pt[];
}

/** Metal and tools at the share u of the ram travel. */
export function state(f: FlowFile, u: number): State {
  const [R, r, xIn] = [f.R as number, f.r as number, f.xIn as number];
  const L = linesAt(f, u);
  const ram = (f.x0 as number) + (f.travel as number) * u;
  const land = f.die.filter((q) => q[1] > -r - 0.3 && q[1] < -r + 0.3).map((q) => q[0]);
  const [x1, exit] = [Math.min(...land), Math.max(...land)];
  const wall = (x: number) => (x <= xIn ? -R : x >= x1 ? -r : lerp(-R, -r, (x - xIn) / (x1 - xIn)));
  // the front face is the last part of the surface line
  const surface = L[0];
  const last = surface.slice(-Math.ceil(R / 2));
  const front = Math.max(xIn, ...last.map((q) => q.x));
  // points of the front skin that stick in the corner of the die no longer belong to the face
  const face = last.filter((q) => q.x > front - 26).map((q) => P(Math.max(q.x, xIn), clamp(q.y, wall(q.x), 0)));
  const edge = [ram, xIn, x1, face[0].x].filter((x) => x >= ram && x <= face[0].x + 0.01).sort((a, b) => a - b);
  return { f, L, ram, exit, front, top: [...edge.map((x) => P(x, wall(x))), ...face.slice(1), P(face[face.length - 1].x, 0)] };
}

/** Front of the product, also when it has left the stored range: it then runs with the volume pushed in by the ram. */
export function frontAt(f: FlowFile, u: number): number {
  const at = 0.3;
  const push = (v: number) => ((f.R as number) / (f.r as number)) ** 2 * (f.travel as number) * v;
  const x = state(f, Math.min(u, at)).front;
  return u <= at ? x : x + push(u) - push(at);
}

const place = (at: Pt, k: number) => (x: number, y: number): Pt => P(at.x + k * x, at.y + k * y);
type Map2 = ReturnType<typeof place>;
const both = (s: State, M: Map2): Pt[] => [...s.top.map((q) => M(q.x, q.y)), ...[...s.top].reverse().map((q) => M(q.x, -q.y))];

/** Container, die and ram around the metal; `inner` is drawn on the metal. */
function press(s: State, M: Map2, k: number, metal: Fill, fibre: Fill, inner: Shape[] = []): Shape[] {
  const { f, ram } = s;
  const [R, xIn] = [f.R as number, f.xIn as number];
  const body = both(s, M);
  const dieAt = (t: 1 | -1) => dieOutline(s).map((q) => M(q.x, t * q.y));
  const lines = s.L.slice(1).flatMap((l) => pieces(l.filter((q) => q.x > ram + 0.5), 22));
  return [
    poly(body, metal, { stroke: 'edge', w: 1.1 }),
    clipTo(body, [...lines.flatMap((l) => (l.every((q) => Math.abs(q.y) < 0.6) ? [] : [line(l.map((q) => M(q.x, q.y)), fibre, 0.6 * Math.sqrt(k), { op: 0.6 }), line(l.map((q) => M(q.x, -q.y)), fibre, 0.6 * Math.sqrt(k), { op: 0.6 })])), ...inner]),
    ...[-1, 1].map((t) => poly([M(-40, t * R), M(xIn, t * R), M(xIn, t * (R + 27)), M(-40, t * (R + 27))], 'die', { stroke: 'edge', w: 1.2 })),
    poly(dieAt(1), 'die2', { stroke: 'edge', w: 1.2 }),
    poly(dieAt(-1), 'die2', { stroke: 'edge', w: 1.2 }),
    poly([M(-60, -R + 0.7), M(ram, -R + 0.7), M(ram, R - 0.7), M(-60, R - 0.7)], 'steel', { stroke: 'edge', w: 1.2, cyl: 'x' }),
  ];
}
/** Upper outline of the die, cut to the size of the drawing. */
export const dieOutline = (s: State): Pt[] => s.f.die.map(([x, y]) => P(Math.min(x, Math.max(s.exit + 22, (s.f.xIn as number) + 34)), Math.max(y, -(s.f.R as number) - 27)));
/** Data of the scenes: flow with the defect and sound flow. */
export const EXTRUDED: Record<'pipe' | 'surface_cracking' | 'chevron', { bad: FlowFile; good: FlowFile }> = { pipe: { bad: pipeFlow, good: soundFlow }, surface_cracking: { bad: soundFlow, good: soundFlow }, chevron: { bad: burst, good: flat } };
const HOT: [Fill, Fill] = ['hot', '#7c2f0c'];
const COLD: [Fill, Fill] = ['work', '#4b5a6b'];

// ───────────────────────────── pipe ─────────────────────────────

/** Oxide skin of the billet and the funnel behind the core (upper half, from the ram to the axis). */
export function skinPose(s: State) {
  const half = Math.ceil((s.f.R as number) / 2);
  // skin of the billet: rear face and cylinder surface
  const skin = s.L[0].slice(0, -half);
  const oxide = pieces(skin.filter((q) => q.x > s.ram - 1), 9);
  // rear face that has left the ram: the funnel
  const rear = skin.slice(0, half + 1);
  const n = rear.findIndex((q) => q.x < s.ram + 0.9);
  const funnel = n > 1 && rear[0].x > s.ram + 4 ? [P(s.ram, rear[n].y), ...rear.slice(0, n).map((q) => P(Math.max(q.x, s.ram), q.y)).reverse()] : [];
  return { oxide, funnel };
}
export const pipeShare = (p: number) => ramp(p, 0.04, 0.95);

export function pipeDefect(p: number): Scene {
  const u = pipeShare(p);
  const col = (f: FlowFile, bad: boolean): Shape[] => {
    const s = state(f, bad ? u : u * 0.985);
    const draw = (M: Map2, k: number): Shape[] => {
      const skin = skinPose(s);
      const oxide = skin.oxide.flatMap((l) => [line(l.map((q) => M(q.x, q.y)), '#3b4048', 3.2 * k ** 0.7), line(l.map((q) => M(q.x, -q.y)), '#3b4048', 3.2 * k ** 0.7)]);
      const [edge, ...hole] = skin.funnel;
      const cavity = edge ? [M(edge.x, edge.y), ...hole.map((q) => M(q.x, q.y)), ...hole.slice(0, -1).reverse().map((q) => M(q.x, -q.y)), M(edge.x, -edge.y)] : [];
      return [...press(s, M, k, HOT[0], HOT[1], oxide), ...(cavity.length ? [voidAt(cavity)] : [])];
    };
    const z = { x: 206, k: 2.05 };
    return [
      clipTo(FIELD, [...draw(place(P(0, EY), 1), 1), axis(P(8, EY), P(360, EY))]),
      poly(rect(z.x - 176 / z.k, EY - 49 / z.k, 352 / z.k, 98 / z.k), 'none', { stroke: 'accent', w: 1, dash: '4 3', op: 0.8 }),
      ...inset(8, 284, 352, 116, 'Close-up: end of the billet at the die', [clipTo(rect(9, 302, 350, 97), draw(place(P(184 - z.k * z.x, 351), z.k), z.k))]),
      ...(u < 1 ? [vec(P(20, 62), P(58, 62), 'velocity', undefined, 2.2)] : []),
    ];
  };
  return {
    shapes: pair(
      [...col(pipeFlow, true), ...(p > 0.93 ? [lead(P(206, EY), P(306, 40), 'Pipe (tailpipe)', 'middle')] : [lead(P(lerp(40, 184, u), EY - 48), P(120, 40), 'Oxide skin', 'middle')]), ...(p > 0.3 && p < 0.9 ? [lead(P(180, EY - 44), P(262, 40), 'Dead metal', 'middle')] : []), ...captions('High wall friction: the centre runs ahead of the skin,', 'at the end it is drawn in behind the core with its oxides')],
      [...col(soundFlow, false), ...(p > 0.93 ? [lead(P(172, EY + 20), P(262, 40), 'Butt, not extruded', 'middle')] : []), ...captions('Lubrication, smaller die angle, uniform temperature:', 'even flow, the last part of the billet is not extruded')],
      'High friction', 'Uniform flow', 10, CH,
    ),
    view: 'Axial section, direct extrusion',
    phase: u < 0.75 ? 'steady flow: the lines show how the metal deforms' : u < 1 ? 'the ram comes close to the die' : 'end of the stroke',
    stages: [['Steady flow', 0.72], ['Billet end', 1]],
    hud: [['Defect', 'pipe (tailpipe, fishtailing)'], ['Cause', 'non-uniform flow draws the surface oxides to the centre'], ['Remedy', 'lubrication, uniform flow, leave a butt, machine the skin off']],
  };
}

// ───────────────────────────── surface cracking ─────────────────────────────

export const GRAINS = { x0: 8, x1: 360, y1: 400, top: 326 };
const vertex = (i: number, j: number): Pt => { const [w, h, a] = [19, 21, 5]; return P(GRAINS.x0 - 12 + i * w + 6 * (hash(i, j) - 0.5), (j === 0 ? GRAINS.top : GRAINS.top + j * h + ((i + j) % 2 ? a : -a)) + (j === 0 ? 0 : 6 * (hash(i, j + 20) - 0.5))); };
/** Boundaries of the grains under the surface of the product. */
export function boundaries(): Pt[][] {
  const lines: Pt[][] = [];
  for (let j = 1; j < 5; j++) lines.push(Array.from({ length: 21 }, (_, i) => vertex(i, j)));
  for (let j = 0; j < 5; j++) for (let i = 0; i < 21; i++) if ((i + j) % 2 === 1) lines.push([vertex(i, j), vertex(i, j + 1)]);
  return lines;
}
/** Outlines of the cracks: each starts at a point of the surface and follows the boundaries. */
export const openedAt = (open: number): Pt[][] => (open <= 0.04 ? [] : [[3, 5, 1], [9, 7, 1.1], [15, 5, 0.9]].map(([i, n, s]) => {
  const k = Math.min(1, open * s);
  const path = [vertex(i, 0)];
  let [c, j] = [i, 0];
  for (let q = 0; q < n; q++) {
    if ((c + j) % 2 === 1) j++; else c += q % 4 === 1 ? 1 : hash(i, q) > 0.5 ? 1 : -1;
    path.push(vertex(c, j));
  }
  const m = Math.max(2, Math.ceil(k * path.length));
  const seen = path.slice(0, m);
  const half = (q: number) => 5.2 * k * (1 - q / m) ** 0.8;
  return [...seen.map((q, z) => P(q.x - half(z), q.y)), ...[...seen].reverse().map((q, z) => P(q.x + half(m - 1 - z), q.y))];
}));

/** Grain structure under the surface of the product; cracks follow its boundaries. */
function structure(bad: boolean, open: number, t: number): Shape[] {
  const { x0, x1, y1, top } = GRAINS;
  const y0 = 302;
  const v = vertex;
  const col: Fill = bad ? '#e0702a' : '#8a5a3c';
  const lines = boundaries().map((l) => line(l, col, bad ? 1.5 : 0.9));
  const flow = (y: number, s: 1 | -1) => vec(P(184 + s * 118, y), P(184 + s * 158, y), bad ? 'force' : 'velocity', undefined, 2);
  return inset(8, 284, 352, 116, bad ? 'Close-up: grains at the surface, too hot' : 'Close-up: grains at the surface', [
    clipTo(rect(x0 + 1, y0, x1 - x0 - 2, y1 - y0 - 1), [
      box(x0, top, x1 - x0, y1 - top, 'hot'),
      ...(bad ? [0, 1, 2, 3].map((i) => box(x0, top, x1 - x0, 12 + 9 * i, '#ffd08a', { op: 0.17 * t })) : []),
      ...lines,
      ...(bad ? openedAt(open).map(voidAt) : []),
      line([P(x0, top), P(x1, top)], 'edge', 1.3),
      ...(bad ? [[3, 1], [9, 1.1], [15, 0.9]].map(([i, k]) => (open > 0.04 ? line([P(v(i, 0).x - 5 * Math.min(1, open * k), top), P(v(i, 0).x + 5 * Math.min(1, open * k), top)], 'bg', 2) : circ(P(-20, 0), 0.1, 'bg'))) : []),
      ...(bad && open > 0 ? [flow(314, -1), flow(314, 1)].map((s) => s) : []),
    ]),
    ...(bad ? [txt(184, 318, 'tension at the surface', 'middle', 'note')] : [txt(184, 318, 'below the hot-short range', 'middle', 'note')]),
  ]);
}

/** Cracks that are born at the end of the die land and travel with the product: outline (x, distance from the axis) on the side t. */
export function firTree(s: State, share: number, t: 1 | -1): Pt[][] {
  const r = s.f.r as number;
  const lead0 = frontAt(s.f, share);
  const out: Pt[][] = [];
  for (let i = 0; i < 60; i++) {
    const x = lead0 - 14 - i * 12.5 - 5 * hash(i, 41);
    if (x < s.exit - 1 || x > 372) continue;
    const k = smooth(ramp(x, s.exit - 2, s.exit + 34));
    const d = (6 + 6 * hash(i, 42 + t)) * k;
    const g = (1.6 + 1.6 * hash(i, 45 + t)) * k;
    out.push([P(x - g, r + 0.6), P(x - g * 0.7 - 1.2 * k, r - d * 0.45), P(x - 3.4 * k, r - d), P(x + g * 0.1 - 0.8 * k, r - d * 0.5), P(x + g, r + 0.6)]);
  }
  return out;
}
/** Share of the stroke (the sound press runs slower) and heat of the surface. */
export const hotPose = (p: number, bad: boolean) => ({ share: (bad ? 0.86 : 0.52) * ramp(p, 0.04, 1), heat: bad ? smooth(ramp(p, 0.08, 0.35)) : 0, open: bad ? smooth(ramp(p, 0.3, 0.8)) : 0 });

export function surfaceCracking(p: number): Scene {
  const u = ramp(p, 0.04, 1);
  const col = (bad: boolean): Shape[] => {
    const f: FlowFile = soundFlow;
    const { share, heat, open } = hotPose(p, bad);
    const s = state(f, share);
    const r = f.r as number;
    const M = place(P(0, EY), 1);
    // the surface heats up by friction and deformation in the die
    const band = [3, 6, 10].map((d) => [-1, 1].map((t) => poly([M((f.xIn as number) - 26, t * (f.R as number)), M(f.xIn as number, t * (f.R as number)), M((f.xIn as number) + 21, t * r), M(420, t * r), M(420, t * (r - d)), M((f.xIn as number) + 22, t * (r - d))], '#ffd27a', { op: 0.3 * heat }))).flat();
    const low = bad ? firTree(s, share, 1) : [];
    const cracks = bad ? firTree(s, share, -1).flatMap((l, i) => [voidAt(l.map((q) => M(q.x, -1 * q.y))), voidAt(low[i].map((q) => M(q.x, q.y)))]) : [];
    return [
      clipTo(FIELD, [...press(s, M, 1, HOT[0], HOT[1], band), ...cracks, axis(P(8, EY), P(360, EY))]),
      ...(u < 1 ? [vec(P(272, EY - 46), P(272 + (bad ? 70 : 38), EY - 46), 'velocity', undefined, 2.4), txt(272, EY - 54, bad ? 'fast' : 'slower', 'start', 'note')] : []),
      ...structure(bad, open, heat),
    ];
  };
  return {
    shapes: pair(
      [...col(true), ...(p > 0.35 ? [lead(P(286, EY + 22), P(306, 258), 'Fir-tree cracks', 'middle')] : []), ...captions('Hot billet, high speed: friction and deformation heat the', 'surface, the grain boundaries tear open (hot shortness)')],
      [...col(false), ...captions('Lower billet temperature and lower extrusion speed:', 'the surface keeps its strength, no cracks')],
      'Too hot, too fast', 'Lower temperature and speed', 10, CH,
    ),
    view: 'Axial section, direct extrusion',
    phase: u <= 0 ? 'billet in the container' : p < 0.35 ? 'the surface heats up in the die' : 'the hot surface tears behind the die',
    stages: [['Surface heats up', 0.35], ['Cracks form behind the die', 1]],
    hud: [['Defect', 'intergranular surface cracks (fir-tree, speed cracks)'], ['Cause', 'high surface temperature, hot shortness'], ['Remedy', 'lower billet temperature and extrusion speed']],
  };
}

// ───────────────────────────── chevron ─────────────────────────────

/** Mean (hydrostatic) stress along the axis from the calculation. */
function stressChart(f: FlowFile, u: number): Shape[] {
  const [x0, w, y0, k] = [54, 296, 342, 28];
  const pts = (f.axis as number[][]).filter((q) => q[0] > 96 && q[0] < 262);
  const X = (x: number) => x0 + ((x - 96) / 166) * w;
  const seen = Math.max(2, Math.round(ramp(u, 0.05, 0.6) * pts.length));
  const curve = pts.slice(0, seen).map(([x, s]) => P(X(x), y0 - k * clamp(s, -1.7, 1.2)));
  const land = f.die.filter((q) => Math.abs(q[1] + (f.r as number)) < 0.3).map((q) => q[0]);
  const [a, b] = [X(f.xIn as number), X(Math.max(...land))];
  // the stretch under tension round the peak
  const peak = curve.reduce((m, q, i) => (q.y < curve[m].y ? i : m), 0);
  let [i0, i1] = [peak, peak];
  while (i0 > 0 && curve[i0 - 1].y < y0) i0--;
  while (i1 < curve.length - 1 && curve[i1 + 1].y < y0) i1++;
  const pull = curve[peak].y < y0 ? curve.slice(i0, i1 + 1) : [];
  return inset(8, 284, 352, 116, 'Mean stress on the axis / flow stress (calculated)', [
    box(a, 304, b - a, 92, 'die', { op: 0.28 }),
    txt((a + b) / 2, 396, 'die', 'middle', 'note'),
    line([P(x0, 304), P(x0, 396)], 'ink', 1), line([P(x0, y0), P(x0 + w, y0)], 'ink', 1),
    txt(x0 - 5, y0 + 4, '0', 'end', 'note'), txt(x0 - 5, y0 + k + 4, '−1', 'end', 'note'),
    txt(x0 + 5, 316, 'tension', 'start', 'note'), txt(x0 + w - 2, 392, 'compression', 'end', 'note'),
    ...(pull.length > 1 ? [poly([P(pull[0].x, y0), ...pull, P(pull[pull.length - 1].x, y0)], 'heat', { op: 0.9 })] : []),
    line(curve, 'velocity', 2),
  ]);
}

/** Plastic zones (upper half): under a steep die only below the die face, under a flat one across the whole section. */
export function zonePose(f: FlowFile, bad: boolean): Pt[] {
  const [R, r, xIn] = [f.R as number, f.r as number, f.xIn as number];
  const x1 = xIn + (R - r) / Math.tan(((f.angle as number) * Math.PI) / 180);
  return bad
    ? [P(xIn - 15, R), ...Array.from({ length: 13 }, (_, i) => { const q = (i / 12) * Math.PI; return P((xIn + x1) / 2 - 22 * Math.cos(q), R - 34 * Math.sin(q) ** 0.8); }), P(x1 + 14, r), P(x1, r), P(xIn, R)]
    : [P(xIn, -R), P(x1, -r), ...Array.from({ length: 11 }, (_, i) => { const q = i / 5 - 1; return P(x1 + 8 * (1 - q * q), q * r); }), P(x1, r), P(xIn, R), ...Array.from({ length: 11 }, (_, i) => { const q = 1 - i / 5; return P(xIn - 14 * (1 - q * q), q * R); })];
}
/** Arrowhead cracks on the axis (upper half): they start on it and run outwards while the metal moves on, the tip points downstream. */
export function burstsAt(s: State): Pt[][] {
  const xIn = s.f.xIn as number;
  return Array.from({ length: 9 }, (_, i) => i).flatMap((i) => {
    const x = s.front - 24 - 25 * i;
    const k = smooth(ramp(x, xIn - 3, xIn + 30));
    if (k <= 0.03) return [];
    const [H, B, W] = [17 * k * (0.9 + 0.2 * hash(i, 3)), 11 * k, 7.5 * k];
    return [[P(x + W * 0.75, 0), P(x - B * 0.05, -H * 0.42), P(x - B, -H), P(x - B * 0.75, -H * 0.5), P(x - W * 0.35, 0)]];
  });
}

export function chevron(p: number): Scene {
  const u = ramp(p, 0.04, 1);
  const col = (f: FlowFile, bad: boolean): Shape[] => {
    const s = state(f, u);
    const M = place(P(0, EY), 1);
    const zone = (bad ? [-1, 1] : [1]).map((t) => poly(zonePose(f, bad).map((q) => M(q.x, t * q.y)), 'heat', { op: 0.75 }));
    const cracks = bad ? burstsAt(s).map((up) => voidAt([...up.map((q) => M(q.x, q.y)), ...up.slice(1, 4).reverse().map((q) => M(q.x, -q.y))])) : [];
    return [
      clipTo(FIELD, [...press(s, M, 1, COLD[0], COLD[1], zone), clipTo(both(s, M), cracks), axis(P(8, EY), P(360, EY))]),
      ...(u < 1 ? [vec(P(20, 62), P(58, 62), 'velocity', undefined, 2.2)] : []),
      ...stressChart(f, u),
    ];
  };
  return {
    shapes: pair(
      [...col(burst, true), lead(P(176, EY - 32), P(214, 40), 'Plastic zone', 'middle'), ...(p > 0.4 ? [lead(P(lerp(200, 240, ramp(p, 0.4, 1)), EY), P(306, 40), 'Centre burst', 'middle')] : []), ...captions('Steep die, small reduction: only the skin is stretched,', 'the rigid centre is pulled and bursts again and again')],
      [...col(flat, false), ...(p > 0.32 ? [lead(P(186, EY - 14), P(262, 40), 'Plastic zone', 'middle')] : []), ...captions('Smaller die angle, larger reduction:', 'the whole section yields, almost no tension in the centre')],
      'Large die angle', 'Small die angle', 10, CH,
    ),
    view: 'Axial section, direct extrusion',
    phase: u <= 0 ? 'billet in the container' : p < 0.4 ? 'the plastic zones form under the die' : 'the centre is loaded again and again',
    stages: [['Start', 0.3], ['Centre bursts', 1]],
    hud: [['Defect', 'centre burst, chevron (arrowhead) cracks'], ['Cause', 'hydrostatic tension on the axis: large die angle, small reduction'], ['Remedy', 'smaller die angle, larger reduction, clean metal']],
  };
}

