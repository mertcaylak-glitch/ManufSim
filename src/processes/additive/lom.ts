/**
 * Sheet lamination: the web of coated paper moves on, a hot roller glues it to the stack, the laser cuts the outline of the
 * part, the waste into cubes and the frame. The cutting path is the one of the solved cutting length.
 */
import { arcPts, type Pt } from '../../core/geometry2d';
import { fmt } from '../../core/format';
import { clamp, lerp } from '../../core/numeric';
import type { Shape } from '../../core/shapes';
import { P, box, circ, dim, group, inset, lead, line, roll, sheetBody, txt, vec } from '../../core/tech';
import { clock, twice, type Clock } from './clock';
import { E, H, LASER, P1, P2, glow, main, mm, ramp, smooth, type AmDrawing } from './kit';
import type { LomValues } from './model';

/** Section (px): top of the web, square cut from it, drawn layer, web moved per layer, how far the stack goes down. */
export const LOM = { y: 200, SL: 150, SR: 330, L: 6, pitch: 194, down: 18, R: 34, park: [128, 352] as [number, number], r: 11 };

// ───────────────────────────── cutting path ─────────────────────────────

export interface Cut { a: Pt; b: Pt; kind: 'outline' | 'cubes' | 'frame' | 'move'; len: number }

/** Outline, waste grid and frame in this order (mm, middle of the sheet square at 0,0), with the moves between them. */
export function cutPath(g: { a: number; B: number; c: number }): { cuts: Cut[]; pitch: number } {
  const cuts: Cut[] = [];
  let at: Pt = P(-g.a / 2, -g.a / 2);
  const go = (a: Pt, b: Pt, kind: Cut['kind']) => {
    const gap = Math.hypot(a.x - at.x, a.y - at.y);
    if (gap > 1e-6) cuts.push({ a: at, b: a, kind: 'move', len: gap });
    cuts.push({ a, b, kind, len: Math.hypot(b.x - a.x, b.y - a.y) });
    at = b;
  };
  const square = (s: number, kind: Cut['kind']) => {
    const q = [P(-s, -s), P(s, -s), P(s, s), P(-s, s), P(-s, -s)];
    for (let i = 0; i < 4; i++) go(q[i], q[i + 1], kind);
  };
  square(g.a / 2, 'outline');
  // at most about a dozen lines each way are drawn, each then stands for several
  const pitch = g.c * Math.max(1, Math.ceil(g.B / 12 / g.c));
  const half = g.B / 2;
  const h = g.a / 2;
  const n = Math.max(0, Math.ceil(g.B / pitch - 1e-9) - 1);
  const xs = Array.from({ length: n }, (_, i) => (i - (n - 1) / 2) * pitch);
  for (const flip of [false, true]) xs.forEach((q, i) => {
    const parts: [number, number][] = Math.abs(q) < h - 1e-9 ? [[-half, -h], [h, half]] : [[-half, half]];
    const run = i % 2 ? [...parts].reverse().map(([s, e]): [number, number] => [e, s]) : parts;
    for (const [s, e] of run) go(flip ? P(s, q) : P(q, s), flip ? P(e, q) : P(q, e), 'cubes');
  });
  square(half, 'frame');
  return { cuts, pitch };
}

/** Moves are drawn four times as fast as cuts. */
const cost = (c: Cut) => (c.kind === 'move' ? c.len / 4 : c.len);

/** Where the laser is after the share u of the path, and how much of each piece is cut. */
export function cutAt(cuts: Cut[], u: number): { at: Pt; on: boolean; done: number[] } {
  const T = cuts.reduce((s, c) => s + cost(c), 0);
  let rest = clamp(u, 0, 1) * T;
  const done: number[] = [];
  let at = cuts[0].a;
  let on = false;
  for (const c of cuts) {
    const k = cost(c);
    const s = k > 0 ? clamp(rest / k, 0, 1) : 1;
    done.push(s);
    if (rest > 0) {
      at = P(lerp(c.a.x, c.b.x, s), lerp(c.a.y, c.b.y, s));
      on = c.kind !== 'move';
    }
    rest -= k;
  }
  return { at, on: on && u > 0 && u < 1, done };
}

// ───────────────────────────── motion ─────────────────────────────

export type LomPhase = 'feed' | 'roll' | 'cut';
export interface LomFrame extends Clock<LomPhase> {
  /** Web moved since the start of this layer (px), top of the finished stack below the top of the web (px). */
  web: number;
  drop: number;
  /** Heated roller: middle (px), lifted (0..1). */
  x: number;
  lift: number;
  /** Share of the cutting path. */
  cut: number;
}

export function lomFrame(g: LomValues, progress: number): LomFrame {
  const c = clock(
    twice<LomPhase>([{ name: 'Feed', kind: 'feed', share: 0.24, s: 0.5 * g.tL }, { name: 'Roll on', kind: 'roll', share: 0.16, s: 0.5 * g.tL }, { name: 'Cut', kind: 'cut', share: 0.6, s: g.tCut }], g.n, 'cut'),
    progress,
  );
  const { L, pitch, down, park } = LOM;
  const { kind, u, layer } = c;
  const [from, to] = layer === 0 ? park : [park[1], park[0]];
  const web = kind === 'feed' ? pitch * smooth(ramp(u, 0.24, 0.76)) : pitch;
  const drop = kind === 'feed' ? (u < 0.5 ? down * smooth(u / 0.24) : lerp(down, L, smooth(ramp(u, 0.76, 1)))) : L;
  const x = kind === 'feed' ? from : kind === 'roll' ? lerp(from, to, ramp(u, 0.12, 0.88)) : to;
  const lift = kind === 'roll' ? 1 - Math.min(ramp(u, 0, 0.12), 1 - ramp(u, 0.88, 1)) : 1;
  return { ...c, web, drop, x, lift, cut: kind === 'cut' ? u : 0 };
}

// ───────────────────────────── drawing ─────────────────────────────

function lomMain(g: LomValues, f: LomFrame, cuts: Cut[]): Shape[] {
  const { y, SL, SR, L, pitch, R, r } = LOM;
  const out: Shape[] = [];
  const k = (SR - SL) / g.B;
  const cx = (SL + SR) / 2;
  const X = (q: number) => cx + q * k;
  const [pl, pr] = [X(-g.a / 2), X(g.a / 2)];
  const done = f.layer;
  const top = y + f.drop;
  const n = 14 + done;
  const yPlat = top + n * L;
  const cube = cuts.filter((c) => c.kind === 'cubes' && c.a.x === c.b.x && Math.min(c.a.y, c.b.y) < 0 && Math.max(c.a.y, c.b.y) > 0).map((c) => c.a.x);
  // stack: waste cubes beside the part, cut layer by layer
  out.push(box(pl, top, pr - pl, n * L, 'work', E(1)));
  for (const [a, b] of [[SL, pl], [pr, SR]]) out.push(box(a, top, b - a, n * L, 'work'), box(a, top, b - a, n * L, 'bg', { op: 0.45 }), box(a, top, b - a, n * L, 'none', E(0.8)));
  for (let i = 1; i < n; i++) out.push(line([P(SL, top + i * L), P(SR, top + i * L)], 'shade', 0.5, { op: 0.55 }));
  for (const q of cube) out.push(line([P(X(q), top), P(X(q), yPlat)], 'edge', 0.7, { op: 0.7 }));
  out.push(box(SL - 14, yPlat, SR - SL + 28, 11, 'die2', E()), box(cx - 10, yPlat + 11, 20, Math.max(0, 372 - yPlat), 'steel', { cyl: 'y', ...E(0.8) }));
  // web: supply roll, idlers, take-up roll
  const [i0, i1] = [100, 388];
  const yi = y + L + 8;
  const moved = done * pitch + f.web;
  const right = arcPts(i1, yi, 8 + L / 2, -Math.PI / 2, 0, 8);
  const left = arcPts(i0, yi, 8 + L / 2, Math.PI, Math.PI * 1.5, 8);
  out.push(sheetBody([P(i0 - 8 - L / 2, 300), ...left], L, 'work', { w: 0.8 }), sheetBody([...right, P(i1 + 8 + L / 2, 300)], L, 'work', { w: 0.8, op: 0.55 }));
  // in the section the web has windows where the squares were cut out; its edges are seen behind them
  const windows: [number, number][] = [0, 1].map((q): [number, number] => [SL + f.web + q * pitch, SR + f.web + q * pitch]);
  let xw = i0;
  for (const [a, b] of windows) {
    const [a1, b1] = [clamp(a, i0, i1), clamp(b, i0, i1)];
    if (a1 > xw) out.push(box(xw, y, a1 - xw, L, 'work', E(0.8)));
    if (b1 > a1 && f.web > 0) out.push(box(a1, y + 1, b1 - a1, L - 2, 'work', { op: 0.35 }));
    xw = Math.max(xw, b1);
  }
  if (xw < i1) out.push(box(xw, y, i1 - xw, L, 'work', E(0.8)));
  if (f.kind === 'feed' && f.web === 0 && f.drop > 0) out.push(box(SL, y + 1, SR - SL, L - 2, 'work', { op: 0.35 * Math.min(1, f.drop / 3) }));
  for (const [x, s] of [[i0 - 8 - L - R, 1], [i1 + 8 + L + R, 1]] as [number, number][]) {
    out.push(circ(P(x, 300), R, 'work', E(1.1)));
    for (let q = R - 5; q > 13; q -= 5) out.push(circ(P(x, 300), q, undefined, { stroke: 'shade', w: 0.6, op: 0.6 }));
    out.push(...roll(P(x, 300), 11, (-moved / R) * (180 / Math.PI) * s, { fill: 'frame', neck: 3.4 }));
  }
  for (const x of [i0, i1]) out.push(...roll(P(x, yi), 8, (moved / 8) * (180 / Math.PI), { neck: 2.2 }));
  // cuts in the new layer that cross the section plane
  if (f.kind === 'cut') {
    const { at, on, done: share } = cutAt(cuts, f.cut);
    cuts.forEach((c, i) => {
      if (c.kind === 'move' || c.a.x !== c.b.x || c.a.y * c.b.y >= 0) return;
      if (share[i] >= Math.abs(c.a.y) / c.len) out.push(line([P(X(c.a.x), y), P(X(c.a.x), y + L)], 'edge', c.kind === 'cubes' ? 0.8 : 1.3));
    });
    const op = Math.min(1, f.u * 25, (1 - f.u) * 25);
    const x = X(at.x);
    if (on) out.push(group([line([P(112, 55), P(x, 55), P(x, y)], LASER, 1.8), glow(P(x, y), 9)], { op }));
  }
  // laser on a plotter: a mirror travels on the rail
  const hx = f.kind === 'cut' ? X(cutAt(cuts, f.cut).at.x) : f.kind === 'feed' ? lerp(done ? SL : pl, pl, smooth(f.u)) : pl;
  out.push(box(12, 40, 100, 30, 'frame', E()), txt(62, 59, 'CO₂ laser', 'middle'), box(140, 34, 330, 6, 'steel', { cyl: 'x', ...E(0.8) }));
  out.push(box(hx - 13, 30, 26, 14, 'frame', E(0.9)), line([P(hx - 8, 47), P(hx + 8, 63)], 'edge', 3), box(hx - 5, 68, 10, 10, 'frame', E(0.8)));
  // heated roller
  const c = P(f.x, y - r - 13 * f.lift);
  const travel = f.kind === 'roll' ? f.x - (done === 0 ? LOM.park[0] : LOM.park[1]) : 0;
  out.push(circ(c, r + 5, '#e8742a', { op: 0.16 }), ...roll(c, r, (travel / r) * (180 / Math.PI), { fill: 'copper', neck: 3.4 }));
  if (f.kind === 'roll') {
    const op = Math.min(1, f.u * 8, (1 - f.u) * 8);
    const s = done === 0 ? 1 : -1;
    out.push(group([vec(P(c.x - 18 * s, c.y - 20), P(c.x + 18 * s, c.y - 20), 'velocity')], { op }));
  }
  if (f.kind === 'feed') {
    const op = clamp(Math.min((f.u - 0.24) * 9, (0.76 - f.u) * 9), 0, 1);
    if (op > 0) out.push(group([vec(P(214, y - 12), P(266, y - 12), 'velocity')], { op }));
  }
  out.push(
    txt(i0 - 8 - L - R, 350, 'Sheet supply', 'middle'),
    txt(i1 + 8 + L + R, 350, 'Waste web', 'middle'),
    lead(P(c.x, c.y - r), P(c.x + (26 * (c.x - 240)) / 112, 142), 'Heated roller', 'middle'),
    lead(P(hx + 7, 56), P(Math.min(hx + 28, 390), 74), 'Mirror', 'start'),
    txt((pl + pr) / 2, top + 58, 'Part', 'middle'),
    lead(P(SL + 9, top + 66), P(SL - 22, top + 60), 'Waste', 'end'),
    lead(P(SR + 6, yPlat + 6), P(SR + 16, yPlat + 38), 'Platform', 'start'),
  );
  if (f.kind !== 'feed') out.push(dim(P(SR + 4, y), P(SR + 4, y + L), -6, ''), txt(SR + 12, y + L + 17, `Δz ×${fmt(L / (g.dz * k), 2)}`, 'start', 'note'));
  return out;
}

function planPanel(g: LomValues, f: LomFrame, cuts: Cut[], pitch: number): Shape[] {
  const { x, y, w, h } = P1;
  const S = 112;
  const k = S / g.B;
  const c = P(x + 74, y + 92);
  const at = (q: Pt) => P(c.x + q.x * k, c.y - q.y * k);
  const [w0, w1, y0, hh] = [x + 1, x + 147, c.y - S / 2 - 8, S + 16];
  const { at: pos, on, done } = cutAt(cuts, f.cut);
  const present = f.kind === 'cut';
  const lines = (share: (i: number) => number): Shape[] => cuts.flatMap((q, i) => (q.kind === 'move' || share(i) <= 0 ? [] : [line([at(q.a), at(P(lerp(q.a.x, q.b.x, share(i)), lerp(q.a.y, q.b.y, share(i))))], 'edge', q.kind === 'cubes' ? 0.9 : 1.6)]));
  const part = box(c.x - (g.a * k) / 2, c.y - (g.a * k) / 2, g.a * k, g.a * k, 'work');
  const out: Shape[] = [];
  if (f.kind === 'feed') {
    // the cut square stays on the stack, the web with its window moves on and covers it with fresh sheet
    const dx = f.web / LOM.pitch * (S + 18);
    const [a, b] = [Math.min(w1, c.x - S / 2 + dx), Math.min(w1, c.x + S / 2 + dx)];
    out.push(box(c.x - S / 2, c.y - S / 2, S, S, 'work', { op: 0.6 }), part, ...lines(() => 1));
    const web = (q0: number, q1: number, yy: number, h2: number) => { if (q1 > q0) out.push(box(q0, yy, q1 - q0, h2, 'var(--panel)'), box(q0, yy, q1 - q0, h2, 'work', { op: 0.6 })); };
    web(w0, a, y0, hh);
    web(b, w1, y0, hh);
    web(a, b, y0, 8);
    web(a, b, y0 + hh - 8, 8);
  } else {
    const plan = f.kind === 'roll' ? smooth(f.u) : 1;
    out.push(box(w0, y0, w1 - w0, hh, 'work', { op: 0.6 }), group([part], { op: plan }), group(cuts.filter((q) => q.kind !== 'move').map((q) => line([at(q.a), at(q.b)], 'muted', 0.5, { op: 0.35 })), { op: plan }), ...lines((i) => (present ? done[i] : 0)));
  }
  if (present) out.push(on ? glow(at(pos), 7) : circ(at(pos), 3, 'none', { stroke: 'force', w: 1 }), circ(at(pos), 2.2, 'force'));
  out.push(line([P(x + 4, c.y), P(x + 144, c.y)], 'muted', 0.7, { dash: '6 3 1 3' }), txt(x + 9, c.y - 4, 'A', 'middle', 'note'));
  const tx = x + 153;
  const m = Math.round(pitch / g.c);
  out.push(
    txt(tx, y + 42, `part a = ${mm(g.a)}`, 'start', 'note'),
    txt(tx, y + 57, `sheet B = ${mm(g.B)}`, 'start', 'note'),
    txt(tx, y + 72, `cubes c = ${mm(g.c)}`, 'start', 'note'),
    ...(m > 1 ? [txt(tx, y + 85, `(1 of ${m} lines drawn)`, 'start', 'note')] : []),
    txt(tx, y + 106, 'cutting length', 'start', 'note'),
    txt(tx, y + 120, mm(g.Lpart + g.Lframe + g.Lwaste), 'start'),
    txt(tx, y + 142, 'A–A: main view', 'start', 'note'),
  );
  return inset(x, y, w, h, 'Cuts in one sheet, plan view', out);
}

function timePanel(g: LomValues, f: LomFrame, cuts: Cut[]): Shape[] {
  const { x, y, w, h } = P2;
  const { done } = cutAt(cuts, f.cut);
  const share = (kind: Cut['kind']) => {
    if (f.kind !== 'cut') return 0;
    let a = 0;
    let b = 0;
    cuts.forEach((c, i) => {
      if (c.kind === kind) {
        a += c.len * done[i];
        b += c.len;
      }
    });
    return b > 0 ? a / b : 1;
  };
  const rows: [string, number, number][] = [
    ['feed and roll', g.tL, f.kind === 'feed' ? f.u / 2 : f.kind === 'roll' ? 0.5 + f.u / 2 : 1],
    ['outline', g.Lpart / g.vc, share('outline')],
    ['waste cubes', g.Lwaste / g.vc, share('cubes')],
    ['frame', g.Lframe / g.vc, share('frame')],
  ];
  const max = Math.max(...rows.map((q) => q[1]), 1e-9);
  const out: Shape[] = [];
  rows.forEach(([name, s, u], i) => {
    const yy = y + 34 + i * 25;
    const len = (100 * s) / max;
    out.push(txt(x + 88, yy + 10, name, 'end', 'note'), box(x + 94, yy, len, 14, 'none', { stroke: 'muted', w: 0.8 }), box(x + 94, yy, len * u, 14, 'velocity', { op: 0.75 }), txt(x + 100 + len, yy + 11, `${fmt(s, 3)} s`, 'start', 'note'));
  });
  out.push(txt(x + 8, y + h - 28, `One layer: ${fmt(g.tCut + g.tL, 3)} s`, 'start'), txt(x + 8, y + h - 12, `${fmt(g.use * 100, 3)} % of the sheet square becomes the part`, 'start', 'note'));
  return inset(x, y, w, h, 'Time for one layer', out);
}

export function lomDrawing(g: LomValues, progress: number): AmDrawing {
  const p = clamp(progress, 0, 1);
  const f = lomFrame(g, p);
  const { cuts, pitch } = cutPath(g);
  const PHASE: Record<LomPhase, string> = { feed: 'stack lowers, web moves on, stack rises', roll: 'hot roller glues the sheet to the stack', cut: 'laser cuts outline, waste cubes and frame' };
  return {
    H,
    shapes: [main(lomMain(g, f, cuts)), ...planPanel(g, f, cuts, pitch), ...timePanel(g, f, cuts)],
    view: 'Section through the stack, sheet lamination',
    scale: 'Schematic, layer thickness enlarged',
    phase: PHASE[f.kind],
    stages: f.stages,
    hud: [
      ['Layer', `${g.n + f.layer} of ${g.N}, Δz = ${mm(g.dz)}`],
      ['Cutting time of a layer', `${fmt(g.tCut, 3)} s`],
      ['Build time', `${fmt(g.t, 3)} min for ${g.N} layers`],
      ['Time in these two layers', `${fmt(f.tNow, 3)} of ${fmt(f.T, 3)} s`],
    ],
    probe: { conserving: false, front: f.tNow, gaps: f.kind === 'roll' && f.lift === 0 ? { 'roller on the sheet': 0 } : {}, rigid: { roller: LOM.r }, schematic: true },
  };
}
