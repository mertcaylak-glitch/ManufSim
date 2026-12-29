/** Rolling defects: wavy edges, zipper cracks, edge cracks, alligatoring. */
import type { Pt } from '../../core/geometry2d';
import { clamp, lerp, linspace } from '../../core/numeric';
import { rect, type Fill, type Scene, type Shape } from '../../core/shapes';
import { ON_METAL, P, TAU, box, clipTo, hash, inset, lead, line, poly, roll, txt, vec } from '../../core/tech';
import { CH, CRACK, blob, pair, ramp, smooth, voidAt } from './parts';

const FIELD = rect(6, 48, 356, 224);
const captions = (a: string, b: string): Shape[] => [txt(184, 418, a), txt(184, 433, b, 'middle', 'note')];

// ───────────────────────────── view of the mill ─────────────────────────────

/** Orthographic view from the front, above: x = rolling direction, y = across, z = up. */
const [AZ, EL] = [(36 * Math.PI) / 180, (36 * Math.PI) / 180];
const S = 1.16;
const [OX, OY] = [214, 146];
const V = (x: number, y: number, z: number): Pt => P(OX + S * (-Math.cos(AZ) * x + Math.sin(AZ) * y), OY + S * (Math.sin(EL) * (Math.sin(AZ) * x + Math.cos(AZ) * y) - Math.cos(EL) * z));
/** Direction to the eye and to the light. */
const EYE = [Math.cos(EL) * Math.sin(AZ), Math.cos(EL) * Math.cos(AZ), Math.sin(EL)];
const LIGHT = [0.34, 0.3, 0.89];
/** Grey of a surface with the normal n; base = its colour [r, g, b]. */
const shade = (n: number[], base: [number, number, number], gloss = 0): Fill => {
  const L = Math.hypot(n[0], n[1], n[2]) || 1;
  const d = Math.max(0, (n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2]) / L);
  const h = [EYE[0] + LIGHT[0], EYE[1] + LIGHT[1], EYE[2] + LIGHT[2]];
  const H = Math.hypot(h[0], h[1], h[2]);
  const s = gloss * Math.max(0, (n[0] * h[0] + n[1] * h[1] + n[2] * h[2]) / L / H) ** 24;
  const c = base.map((v) => Math.round(clamp(v * (0.42 + 0.62 * d) + 255 * s, 0, 255)));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
};
const STEEL: [number, number, number] = [196, 204, 214];
const SHEET: [number, number, number] = [186, 198, 212];

const RR = 23; // roll radius
const WR = 74; // half length of the roll body
const W = 54; // half width of the strip
const T = 2.4; // half thickness of the strip

/** Load, travel of the strip, its front end and the turning of the rolls (rad). */
export const millPose = (p: number) => {
  const travel = 330 * ramp(p, 0.1, 1);
  return { load: smooth(ramp(p, 0, 0.14)), travel, front: Math.min(210, travel), turn: travel / RR };
};
/** Rolls under load: distance of the axis from the middle of the strip and radius at the place y; the ends bend by `sag` towards the strip. */
export const rollForm = (sag: number, crown: number) => ({
  axis: (y: number) => RR + T + 0.332 * sag + 0.25 * crown - sag * (y / WR) ** 2,
  r: (y: number) => RR + crown * (1 - (y / WR) ** 2) - crown * 0.5,
});
export const MILL = { RR, WR, W, T, slab: 3.4 * T, back: -74 };

/** Roll with its axis bent by `sag` at the ends (z), crowned by `crown` in the middle, turned by `turn` rad. */
function rollBody(side: 1 | -1, sag: number, crown: number, turn: number): Shape[] {
  const form = rollForm(sag, crown);
  const ys = linspace(-WR, WR, 13);
  const c = (y: number) => side * form.axis(y);
  const r = form.r;
  const n = 26;
  const at = (a: number, y: number, k = 1): Pt => V(k * r(y) * Math.cos(a), y, c(y) + k * r(y) * Math.sin(a));
  const seen = (a: number) => Math.cos(a) * EYE[0] + Math.sin(a) * EYE[2] > -0.04;
  const body: Shape[] = [];
  for (let i = 0; i < n; i++) {
    const [a, b] = [(i * TAU) / n, ((i + 1) * TAU) / n];
    if (!seen(a) && !seen(b)) continue;
    const m = (a + b) / 2;
    const f = shade([Math.cos(m), 0, Math.sin(m)], STEEL, 0.5);
    body.push(poly([...ys.map((y) => at(a, y)), ...[...ys].reverse().map((y) => at(b, y))], f, { stroke: f, w: 0.8 }));
  }
  // grinding marks that show the turning
  const marks = Array.from({ length: 7 }, (_, i) => turn * side + (i * TAU) / 7).filter((a) => Math.cos(a) * EYE[0] + Math.sin(a) * EYE[2] > 0.05).map((a, i) => line(ys.map((y) => at(a, y)), i % 7 === 0 ? '#5d6b7b' : '#7d8a99', 0.8, { op: 0.75 }));
  const cap = (y: number, k: number, f: Fill): Shape => poly(Array.from({ length: 30 }, (_, i) => { const a = (i * TAU) / 30; return V(k * Math.cos(a), y, c(Math.min(y, WR)) - side * (y > WR ? (sag * 2 * (y - WR)) / WR : 0) + k * Math.sin(a)); }), f, { stroke: 'edge', w: 1 });
  const neck: Shape[] = [];
  const zn = (y: number) => c(WR) - (side * (sag * 2 * (y - WR))) / WR;
  for (let i = 0; i < 16; i++) {
    const [a, b] = [(i * TAU) / 16, ((i + 1) * TAU) / 16];
    const m = (a + b) / 2;
    if (Math.cos(m) * EYE[0] + Math.sin(m) * EYE[2] < -0.1) continue;
    const f = shade([Math.cos(m), 0, Math.sin(m)], STEEL, 0.4);
    neck.push(poly([[a, WR], [b, WR], [b, WR + 20], [a, WR + 20]].map(([q, y]) => V(10 * Math.cos(q), y, zn(y) + 10 * Math.sin(q))), f, { stroke: f, w: 0.6 }));
  }
  const edge = (a: number) => line(ys.map((y) => at(a, y)), 'edge', 1);
  // silhouette: where the surface turns away from the eye
  const s0 = Math.atan2(-EYE[0], EYE[2]);
  const key = turn * side;
  return [
    ...body, ...marks, edge(s0), edge(s0 + Math.PI),
    cap(WR, r(WR), shade([0, 1, 0], STEEL)), ...neck, cap(WR + 20, 10, shade([0, 1, 0], STEEL)),
    line([V(0, WR + 20, zn(WR + 20)), V(8 * Math.cos(key), WR + 20, zn(WR + 20) + 8 * Math.sin(key))], '#2f5fd0', 2),
  ];
}

export interface Opening { s: number; w0: number; w1: number; g: number }
interface Strip {
  /** Height of the surface at the place s of the strip (material) and w = −1..1 across. */
  z?: (s: number, w: number) => number;
  /** Openings: [s, w0, w1, width] in the strip. */
  cracks?: Opening[];
}
/** Height of the surface above the middle of the flat strip: the waves rise behind the rolls. */
export const waveAt = (z: NonNullable<Strip['z']>, travel: number) => (x: number, w: number) => smooth(ramp(x, 4, 60)) * z(x - travel, w);
/** Outline of a crack in the strip (x along it, w across it) once it has left the rolls. */
export function openingAt(c: Opening, travel: number, front: number): { x: number; w: number }[] | undefined {
  const x = c.s + travel;
  if (x < 5 || x > front - 3) return undefined;
  const k = smooth(ramp(x, 4, 46));
  const m = 6;
  const lens = Math.abs(c.w0) < 1 && Math.abs(c.w1) < 1;
  const h = (i: number) => c.g * k * (lens ? Math.sin((i / m) * Math.PI) ** 0.7 : (1 - i / m) ** 0.85);
  const pts = Array.from({ length: m + 1 }, (_, i) => ({ w: lerp(c.w0, lerp(c.w0, c.w1, lens ? 1 : 0.35 + 0.65 * k), i / m), h: h(i), j: 1.1 * (hash(i, Math.round(c.s * 7)) - 0.5) }));
  return [...pts.map((q) => ({ x: x + q.j - q.h, w: q.w })), ...[...pts].reverse().map((q) => ({ x: x + q.j + q.h * 0.8, w: q.w }))];
}

/** Strip between the rolls and its front end. */
function strip(front: number, travel: number, o: Strip): Shape[] {
  if (front < 1) return [];
  const up = o.z ? waveAt(o.z, travel) : () => 0;
  const Z = (x: number, w: number) => T + up(x, w);
  const n = Math.max(3, Math.round(front / 3.2));
  const xs = linspace(0, front, n + 1);
  const ws = o.z ? [-1, -0.86, -0.7, -0.5, 0, 0.5, 0.7, 0.86, 1] : [-1, 1];
  const out: Shape[] = [];
  // near side face below the edge w = 1, then the surface from the rolls to the front
  if (o.z) {
    for (let i = 0; i < n; i++) for (let j = 0; j < ws.length - 1; j++) {
      const [a, b, u, v] = [xs[i], xs[i + 1], ws[j], ws[j + 1]];
      const zz = [Z(a, u), Z(b, u), Z(b, v), Z(a, v)];
      const f = shade([-(zz[1] - zz[0] + zz[2] - zz[3]) / 2 / (b - a), -(zz[3] - zz[0] + zz[2] - zz[1]) / 2 / ((v - u) * W), 1], SHEET, 0.18);
      out.push(poly([V(a, u * W, zz[0]), V(b, u * W, zz[1]), V(b, v * W, zz[2]), V(a, v * W, zz[3])], f, { stroke: f, w: 0.7 }));
    }
  } else out.push(poly([V(0, -W, T), V(front, -W, T), V(front, W, T), V(0, W, T)], shade([0, 0, 1], SHEET, 0.18)));
  const side = xs.map((x) => V(x, W, Z(x, 1)));
  const low = xs.map((x) => V(x, W, Z(x, 1) - 2 * T));
  out.push(poly([...side, ...low.reverse()], shade([0, 1, 0], SHEET), { stroke: 'edge', w: 0.8 }));
  const we = linspace(-1, 1, 17);
  out.push(poly([...we.map((w) => V(front, w * W, Z(front, w))), ...[...we].reverse().map((w) => V(front, w * W, Z(front, w) - 2 * T))], shade([1, 0, 0], SHEET), { stroke: 'edge', w: 0.8 }));
  out.push(line(xs.map((x) => V(x, -W, Z(x, -1))), 'edge', 0.9), line(we.map((w) => V(front, w * W, Z(front, w))), 'edge', 0.9));
  // marks across the strip that travel with it
  for (let i = 0; i < 20; i++) {
    const x = front - 12 - i * 17;
    if (x > 6) out.push(line(we.map((w) => V(x, w * W, Z(x, w))), '#6b7a8b', 0.6, { op: 0.45 }));
  }
  for (const c of o.cracks ?? []) {
    const l = openingAt(c, travel, front);
    if (l) out.push(voidAt(l.map((q) => V(q.x, q.w * W, T))));
  }
  return out;
}

/** Rolls and strip; bend = deflection of the axes, crown = camber of the rolls. */
function mill(p: number, o: Strip & { bend: number; crown: number }): Shape[] {
  const { load, travel, front, turn } = millPose(p);
  const { slab, back } = MILL;
  return [
    clipTo(FIELD, [
      // slab that enters behind the rolls
      poly([V(back, -W, slab), V(-6, -W, slab), V(-6, W, slab), V(back, W, slab)], shade([0, 0, 1], SHEET, 0.1), { stroke: 'edge', w: 0.8 }),
      poly([V(back, W, slab), V(-6, W, slab), V(-6, W, -slab), V(back, W, -slab)], shade([0, 1, 0], SHEET), { stroke: 'edge', w: 0.8 }),
      ...rollBody(-1, o.bend * load, o.crown, turn),
      ...strip(front, travel, o),
      ...rollBody(1, o.bend * load, o.crown, turn),
    ]),
    ...(o.bend > 0 && p < 1 ? [vec(P(V(0, WR + 10, 0).x, V(0, WR + 10, 2 * RR).y - 30), P(V(0, WR + 10, 0).x, V(0, WR + 10, RR + 12).y - 6), 'force', undefined, 2.4), vec(P(V(0, WR + 10, 0).x, V(0, WR + 10, -2 * RR).y + 24), P(V(0, WR + 10, 0).x, V(0, WR + 10, -RR - 12).y + 4), 'force', undefined, 2.4)] : []),
    vec(V(96, W + 26, 0), V(140, W + 26, 0), 'velocity', undefined, 2.2),
    txt(V(118, W + 26, 0).x + 4, V(118, W + 26, 0).y + 20, 'rolling direction', 'middle', 'note'),
  ];
}

/**
 * Roll gap from the front with the length that every fibre of the strip would like to have, and the stress that keeps
 * the strip in one piece. shape > 0: edges rolled thinner (bent rolls), < 0: centre rolled thinner (too much camber).
 */
function gapView(shape: number, load: number, title: string): Shape[] {
  const [cx, w, yc] = [94, 66, 350];
  const g = (t: number) => 5.5 + shape * load * (2.6 - 5.4 * t * t) * 0.62;
  const xs = linspace(-1.12, 1.12, 29);
  const edge = (s: 1 | -1) => xs.map((t) => P(cx + w * t, yc - s * g(Math.min(1.12, Math.abs(t)))));
  const body = (s: 1 | -1) => [...edge(s), ...[...xs].reverse().map((t) => P(cx + w * t, yc - s * (g(shape < 0 ? 1.12 : Math.abs(t)) + 23 + (shape < 0 ? -2 : 0))))];
  const strip2 = linspace(-0.82, 0.82, 25);
  // elongation: thin places are longer; the mean is held by all fibres together
  const [x0, x1, y0] = [204, 346, 352];
  const e = (t: number) => -shape * load * (1 - 3 * t * t) * 9;
  const X = (t: number) => lerp(x0, x1, (t + 1) / 2);
  const ts = linspace(-1, 1, 33);
  const area = (sg: 1 | -1, fill: Fill): Shape[] => {
    const part = ts.map((t) => P(X(t), y0 + clamp(sg * e(t), 0, 99) * sg));
    return [poly([P(x0, y0), ...part, P(x1, y0)], fill, { op: 0.75 })];
  };
  return inset(8, 284, 352, 116, title, [
    ...[1, -1].map((s) => poly(body(s as 1 | -1), 'steel', { stroke: 'edge', w: 1, cyl: 'x' })),
    poly([...strip2.map((t) => P(cx + w * t, yc - g(Math.abs(t)))), ...[...strip2].reverse().map((t) => P(cx + w * t, yc + g(Math.abs(t))))], 'work', { stroke: 'edge', w: 0.9 }),
    line([P(186, 306), P(186, 394)], 'muted', 0.7),
    txt((x0 + x1) / 2, 314, 'Stress over the width', 'middle', 'note'),
    ...(shape ? [...area(-1, 'heat'), ...area(1, '#86aee0'), line(ts.map((t) => P(X(t), y0 + e(t))), 'ink', 1.4)] : []),
    line([P(x0 - 4, y0), P(x1 + 4, y0)], 'ink', 1),
    ...(shape && load > 0.5 ? [txt((x0 + x1) / 2, y0 + (shape > 0 ? -14 : 24), shape > 0 ? 'tension' : 'compression', 'middle', 'note'), txt(X(-0.82), y0 + (shape > 0 ? 36 : -26), shape > 0 ? 'compr.' : 'tension', 'middle', 'note'), txt(X(0.82), y0 + (shape > 0 ? 36 : -26), shape > 0 ? 'compr.' : 'tension', 'middle', 'note')] : shape ? [] : [txt((x0 + x1) / 2, y0 + 20, 'even, no residual tension', 'middle', 'note')]),
  ]);
}

const stages: [string, number][] = [['Roll force acts', 0.14], ['Strip leaves the rolls', 1]];
const phase = (p: number) => (p < 0.14 ? 'the roll force builds up' : 'the strip leaves the rolls');
const load = (p: number) => smooth(ramp(p, 0, 0.14));

export const WAVE = (s: number, w: number) => 7.5 * Math.abs(w) ** 4 * Math.sin(s / 7.4 + (w > 0 ? 0 : 1.3)) * (0.8 + 0.2 * Math.sin(s / 31));
export const ZIPPER: Opening[] = Array.from({ length: 26 }, (_, i) => ({ s: -12 - i * 13.5 - 8 * hash(i, 1), w0: -0.08 - 0.16 * hash(i, 2) + 0.12 * (hash(i, 5) - 0.5), w1: 0.09 + 0.16 * hash(i, 3) + 0.12 * (hash(i, 5) - 0.5), g: 1.5 + 2.4 * hash(i, 4) }));
export const TORN: Opening[] = [1, -1].flatMap((t) => Array.from({ length: 26 }, (_, i) => ({ s: -8 - i * 13 - 5 * hash(i, 11 + t), w0: t, w1: t * (1 - 0.16 - 0.24 * hash(i, 14 + t)), g: 2.2 + 2.4 * hash(i, 17 + t) })));

export function wavyEdges(p: number): Scene {
  return {
    shapes: pair(
      [...mill(p, { bend: 5, crown: 0, z: WAVE }), ...gapView(1, load(p), 'Bent rolls from the front (enlarged)'), ...(p > 0.45 ? [lead(V(112, -W * 0.98, 6), P(20, 84), 'Wavy edge', 'start')] : []), ...captions('The rolls bend: the edges are rolled thinner and get', 'longer than the centre, they have no room and buckle')],
      [...mill(p, { bend: 0, crown: 0 }), ...gapView(0, load(p), 'Cambered rolls under load: even gap'), ...captions('Roll camber, backup rolls or a smaller roll force:', 'the same reduction over the whole width, flat strip')],
      'Bent rolls', 'Even roll gap', 10, CH,
    ),
    view: 'Two-high mill, seen from the exit side', phase: phase(p), stages,
    hud: [['Defect', 'wavy edges'], ['Cause', 'roll bending: edges elongate more than the centre'], ['Remedy', 'roll camber, backup rolls, smaller roll force']],
  };
}

export function zipperCracks(p: number): Scene {
  return {
    shapes: pair(
      [...mill(p, { bend: 5, crown: 0, cracks: ZIPPER }), ...gapView(1, load(p), 'Bent rolls from the front (enlarged)'), ...(p > 0.45 ? [lead(V(118, 0, T), P(20, 84), 'Zipper cracks', 'start')] : []), ...captions('The longer edges pull at the centre of the strip:', 'if the metal is not ductile enough, it cracks there')],
      [...mill(p, { bend: 0, crown: 0 }), ...gapView(0, load(p), 'Cambered rolls under load: even gap'), ...captions('Even roll gap and a ductile strip:', 'no tension in the centre, right rolling temperature')],
      'Bent rolls, low ductility', 'Even roll gap', 10, CH,
    ),
    view: 'Two-high mill, seen from the exit side', phase: phase(p), stages,
    hud: [['Defect', 'cracks along the centre line'], ['Cause', 'roll bending and poor ductility'], ['Remedy', 'roll camber, higher rolling temperature or annealing']],
  };
}

export function edgeCracks(p: number): Scene {
  return {
    shapes: pair(
      [...mill(p, { bend: 0, crown: 4, cracks: TORN }), ...gapView(-1, load(p), 'Too much camber, from the front (enlarged)'), ...(p > 0.45 ? [lead(V(116, -W * 0.9, T), P(20, 84), 'Edge cracks', 'start')] : []), ...captions('Too much camber: the centre is rolled longer and pulls', 'at the edges, which tear if the ductility is too low')],
      [...mill(p, { bend: 0, crown: 0 }), ...gapView(0, load(p), 'Right camber under load: even gap'), ...captions('Right camber, edge rolls or trimmed edges,', 'enough ductility at the rolling temperature')],
      'Too much camber, low ductility', 'Even roll gap', 10, CH,
    ),
    view: 'Two-high mill, seen from the exit side', phase: phase(p), stages,
    hud: [['Defect', 'cracks at both edges'], ['Cause', 'tension in the edges, poor ductility'], ['Remedy', 'less camber, edging, higher ductility']],
  };
}

// ───────────────────────────── alligatoring ─────────────────────────────

export const BITE = { xc: 138, yc: 160, R: 46, h0: 25 };
/** Slab in the roll gap: outlines of its two halves (y from the middle), split end, planes and pores that travel with it. */
export function jawPose(p: number, bad: boolean) {
  const { xc, R, h0 } = BITE;
  const travel = 150 * ramp(p, 0.03, 0.96);
  const hf = bad ? 18.5 : 11.5; // the sound plate gets the larger reduction
  const La = Math.sqrt(R * R - (R - (h0 - hf)) ** 2);
  const h = (x: number) => (x <= xc - La ? h0 : x >= xc ? hf : hf + R - Math.sqrt(R * R - (xc - x) ** 2));
  // constant flow: a plane at the entry coordinate a stands at x(a)
  const N = 240;
  const grid = linspace(xc - La, xc, N);
  const time: number[] = [0];
  for (let i = 1; i < N; i++) time.push(time[i - 1] + ((grid[1] - grid[0]) * h(grid[i])) / h0);
  const place = (a: number): number => {
    if (a <= 0) return xc - La + a;
    if (a >= time[N - 1]) return xc + ((a - time[N - 1]) * h0) / hf;
    const i = time.findIndex((q) => q >= a);
    return lerp(grid[i - 1], grid[i], (a - time[i - 1]) / (time[i] - time[i - 1]));
  };
  const head = place(travel - 6);
  const out = Math.max(0, head - xc);
  const jaw = bad ? Math.min(118, out * 0.82) : 0;
  const x0 = head - jaw;
  const open = (x: number) => (jaw > 0 && x > x0 ? 34 * (jaw / 118) ** 1.2 * ((x - x0) / 118) ** 1.65 * 1.6 : 0);
  const rag = (x: number, s: number) => (x > x0 + 1 ? 1.2 * (hash(Math.round((x - head) / 3), s) - 0.5) : 0);
  const xs = [...linspace(6, Math.max(6, x0), 40), ...(jaw > 1 ? linspace(x0, head, 42).slice(1) : [])];
  const top = xs.map((x) => P(x, -h(x) - open(x)));
  const mid = (s: number) => xs.map((x) => P(x, -open(x) + rag(x, s)));
  // planes that were straight before the bite: the surface layers of the weakly reduced slab run ahead
  const planes: { x: number; lag: number }[] = [];
  for (let i = 0; i < 40; i++) {
    const x = place(travel - 14 - i * 11);
    if (x >= 8 && x <= head - 2) planes.push({ x, lag: (bad ? 7 : 2.4) * ramp(x, xc - La, xc) });
  }
  // pores and inclusions of the ingot in the middle plane: half length a, half height b
  const pores = bad ? Array.from({ length: 60 }, (_, i) => {
    const x = place(travel - 10 - i * 7.3 - 4 * hash(i, 5));
    if (x < 8 || x > x0 - 1) return undefined;
    const k = ramp(x, xc - La, xc);
    return { i, x, y: 5 * (hash(i, 6) - 0.5) * (1 - 0.5 * k), a: 1.5 + 1.3 * hash(i, 7) + 1.6 * k, b: lerp(1.4, 0.7, k) };
  }).filter((q) => !!q) : [];
  /** Turn of the rolls: the plate leaves with their surface speed. */
  const deg = ((travel * h0) / hf / R) * (180 / Math.PI);
  return { hf, h, travel, deg, head, jaw, x0, open, rag, xs, top, mid, planes, pores };
}

export function alligatoring(p: number): Scene {
  const { xc, yc, R } = BITE;
  const col = (bad: boolean): Shape[] => {
    const { hf, h, deg, head, jaw, x0, open, rag, xs, top, mid, planes, pores: holes } = jawPose(p, bad);
    const upper = [...top.map((q) => P(q.x, yc + q.y)), ...mid(1).reverse().map((q) => P(q.x, yc + q.y))];
    const lower = [...top.map((q) => P(q.x, yc - q.y)), ...mid(2).reverse().map((q) => P(q.x, yc - q.y))];
    const lines = planes.flatMap(({ x, lag }) => [1, -1].map((t) => line(linspace(0.02, 1, 9).map((q) => { const X = Math.min(head - 0.5, x - lag * (1 - q * q)); return P(X, yc - t * (open(X) + q * h(X))); }), 'shade', 0.8, { op: 0.6 })));
    const pores = holes.map((q) => poly(blob(P(q.x, yc + q.y), q.a, q.b, q.i, 0.25, 9), '#2c343d'));
    const detail = ((): Shape[] => {
      // the middle plane from close by: pores are drawn out, join, and the slab opens
      const [x1, x2, y1, y2] = [8, 360, 302, 400];
      const ym = 351;
      const gone = ramp(p, 0.25, 0.85);
      const s = p * 420;
      if (!bad) return inset(8, 284, 352, 116, 'Close-up: middle of the thickness', [clipTo(rect(x1 + 1, y1, x2 - x1 - 2, y2 - y1 - 1), [box(x1, y1, 352, 98, 'work'), ...Array.from({ length: 17 }, (_, i) => { const x = x1 + (((i * 26 + s) % 442) + 442) % 442 - 40; return line(linspace(-49, 49, 9).map((y) => P(x + 4 * (y / 49) ** 2, ym + y)), 'shade', 0.9, { op: 0.6 }); }), ...[320, 336, 366, 384].map((y) => line([P(x1, y), P(x2, y)], 'shade', 0.7, { op: 0.4 }))])]);
      const gap = (x: number) => 30 * gone * ramp(x, x1 + 352 * (1 - 0.86 * gone), x2 + 40) ** 1.3 * 1.5;
      const xx = linspace(x1, x2, 90);
      const upE = xx.map((x) => P(x, ym - gap(x) + (gap(x) > 0.3 ? 2.4 * (hash(Math.round(x / 4), 3) - 0.5) : 0)));
      const loE = xx.map((x) => P(x, ym + gap(x) + (gap(x) > 0.3 ? 2.4 * (hash(Math.round(x / 4), 4) - 0.5) : 0)));
      const tip = xx.findIndex((x) => gap(x) > 0.3);
      return inset(8, 284, 352, 116, 'Close-up: pores in the middle of the thickness join', [clipTo(rect(x1 + 1, y1, x2 - x1 - 2, y2 - y1 - 1), [
        box(x1, y1, 352, 98, 'work'),
        ...Array.from({ length: 24 }, (_, i) => { const x = x1 + ((i * 17.3 + 12 * hash(i, 21) + s * 0.55) % 390) - 16; if (tip >= 0 && x > xx[tip] - 4) return poly([P(0, 0), P(0, 0.1), P(0.1, 0)], 'none'); const k = ramp(x, x1, x1 + 260); return poly(blob(P(x, ym + 16 * (hash(i, 22) - 0.5) * (1 - 0.7 * k)), 4 + 3 * hash(i, 23) + 7 * k, lerp(3.6, 1.8, k), i, 0.22, 12), 'bg', { stroke: '#39424d', w: 0.9 }); }),
        ...(tip >= 0 ? [poly([...upE.slice(tip), ...loE.slice(tip).reverse()], 'bg'), line(upE.slice(tip), CRACK, 1.6), line(loE.slice(tip), CRACK, 1.6)] : []),
        vec(P(70, 318), P(118, 318), ON_METAL, undefined, 2), vec(P(70, 386), P(118, 386), ON_METAL, undefined, 2),
      ])]);
    })();
    return [
      clipTo(FIELD, [
        poly(upper, 'work', { stroke: 'edge', w: 1 }), poly(lower, 'work', { stroke: 'edge', w: 1 }),
        ...(x0 > 8 ? [box(6.5, yc - 1.2, Math.max(0, (jaw > 0 ? x0 : head) - 7.5), 2.4, 'work')] : []),
        ...lines, ...pores,
        ...(jaw > 2 ? [line(xs.filter((x) => x >= x0).map((x) => P(x, yc - open(x) + rag(x, 1))), CRACK, 1.7), line(xs.filter((x) => x >= x0).map((x) => P(x, yc + open(x) - rag(x, 2))), CRACK, 1.7)] : []),
        ...roll(P(xc, yc - hf - R), R, -deg, { fill: 'steel', marks: 6 }),
        ...roll(P(xc, yc + hf + R), R, deg, { fill: 'steel', marks: 6 }),
      ]),
      vec(P(18, yc - 42), P(58, yc - 42), 'velocity', undefined, 2.2),
      ...detail,
      ...(bad && jaw > 40 ? [lead(P(Math.min(head - 14, 340), yc), P(306, 40), 'Split along the middle', 'middle')] : bad ? [lead(P(36, yc), P(96, 40), 'Pores of the ingot', 'middle')] : []),
    ];
  };
  return {
    shapes: pair(
      [...col(true), ...captions('Small reduction: only the surface layers are stretched,', 'the weak middle of the ingot is torn open like a jaw')],
      [...col(false), ...captions('Sound ingot and a larger reduction per pass:', 'the deformation reaches the middle of the thickness')],
      'Weak centre, small reduction', 'Sound ingot, larger reduction', 10, CH,
    ),
    view: 'Longitudinal section of the roll gap',
    phase: p < 0.3 ? 'the slab enters the roll gap' : 'the plate leaves the roll gap',
    stages: [['Bite', 0.3], ['Plate leaves', 1]],
    hud: [['Defect', 'the end splits along the middle plane'], ['Cause', 'non-uniform deformation, defects of the ingot'], ['Remedy', 'sound ingots, larger reduction per pass']],
  };
}
