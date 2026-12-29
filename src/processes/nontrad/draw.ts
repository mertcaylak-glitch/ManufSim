/**
 * Technical drawing of the non-traditional machining variants. Motion comes from scene.ts (tested);
 * every number on the sheet comes from compute() via ntValues(), typical values of the qualitative variants are the
 * typical table values and are marked "typical".
 */
import { arcPts, type Pt } from '../../core/geometry2d';
import { fmt } from '../../core/format';
import { clamp, lerp } from '../../core/numeric';
import { rect, type Fill, type Scene, type Shape } from '../../core/shapes';
import { DEG, P, TAU, axis, box, circ, clipTo, dim, flow, group, hash, inset, lead, line, mod, poly, rotArrow, scaleBar, swarf, txt, vec, wheel } from '../../core/tech';
import { EBM, ECG, ETCH_STAGES, RUN, SHEET, TRAV, USM, WIRE, ebmFrame, ecgFrame, ecgSurface, etchFrame, sinkFrame, traverseFrame, usmFrame, wireFrame, type NtValues } from './scene';

export const W = SHEET.W;
const H = SHEET.H;
const MW = SHEET.main;
const PX = SHEET.px;
const PW = SHEET.pw;
const P1 = { y: 10, h: 166 };
const P2 = { y: 186, h: 176 };

export interface NtDrawing extends Scene {
  H: number;
  scale: string;
}

const E = (w = 1.1) => ({ stroke: 'edge' as const, w });
const mm = (v: number) => `${fmt(v, 3)} mm`;
const LASER: Fill = 'rgb(214 48 40)';
const EBEAM: Fill = 'rgb(84 112 232)';
const GLASS: Fill = 'rgb(196 222 236)';
const DIAMOND: Fill = 'rgb(206 226 236)';

// ───────────────────────────── drawing helpers ─────────────────────────────

/** Section hatching as lines over the part colour, fixed to the point o of the part (moves with it). */
function hatch(pts: Pt[], o: Pt, deg = 45, pitch = 5.5, op = 0.5): Shape {
  const xs = pts.map((q) => q.x);
  const ys = pts.map((q) => q.y);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const d = P(Math.cos(deg * DEG), Math.sin(deg * DEG));
  const n = P(-d.y, d.x);
  const cs = [P(x0, y0), P(x1, y0), P(x1, y1), P(x0, y1)].map((c) => (c.x - o.x) * n.x + (c.y - o.y) * n.y);
  const L = Math.hypot(x1 - x0, y1 - y0) + 4;
  const mid = P((x0 + x1) / 2, (y0 + y1) / 2);
  const lines: Shape[] = [];
  for (let i = Math.floor(Math.min(...cs) / pitch); i <= Math.ceil(Math.max(...cs) / pitch); i++) {
    const b = P(o.x + n.x * i * pitch, o.y + n.y * i * pitch);
    const t = (mid.x - b.x) * d.x + (mid.y - b.y) * d.y;
    const m = P(b.x + d.x * t, b.y + d.y * t);
    lines.push(line([P(m.x - d.x * L, m.y - d.y * L), P(m.x + d.x * L, m.y + d.y * L)], 'edge', 0.55, { op }));
  }
  return clipTo(pts, lines);
}

/** Part cut by the section plane: fill, hatch, outline. */
const sect = (pts: Pt[], fill: Fill, o: Pt, deg = 45, pitch = 5.5): Shape[] => [poly(pts, fill), hatch(pts, o, deg, pitch), poly(pts, 'none', E())];

/** Glow of a discharge, melt pool or beam spot. */
const glow = (c: Pt, r: number, op = 1): Shape => circ(c, r, { g: 'rad', c, r, stops: [[0, '#fff6da', 1], [0.3, '#ffd27a', 0.9], [0.7, '#f08a2c', 0.35], [1, '#f08a2c', 0]] }, { op });

/** Zig-zag discharge channel from a to b. */
function zigzag(a: Pt, b: Pt, seed: number, n = 6, amp = 2.6): Pt[] {
  const L = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const nx = -(b.y - a.y) / L;
  const ny = (b.x - a.x) / L;
  return Array.from({ length: n + 1 }, (_, i) => {
    const s = i / n;
    const j = i === 0 || i === n ? 0 : (hash(seed, i) - 0.5) * 2 * amp;
    return P(lerp(a.x, b.x, s) + nx * j, lerp(a.y, b.y, s) + ny * j);
  });
}

/** n particles carried along a path; `travel` px have passed. */
function carried(path: Pt[], travel: number, n: number, r: number, fill: Fill, seed = 0, spread = 0, extra: Partial<Extract<Shape, { k: 'circle' }>> = {}): Shape[] {
  let L = 0;
  for (let i = 1; i < path.length; i++) L += Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y);
  const out: Shape[] = [];
  for (let i = 0; i < n; i++) {
    let s = mod(travel + (i * L) / n + hash(i, seed) * (L / n) * 0.6, L);
    let k = 1;
    for (; k < path.length; k++) {
      const seg = Math.hypot(path[k].x - path[k - 1].x, path[k].y - path[k - 1].y);
      if (s <= seg) break;
      s -= seg;
    }
    const a = path[Math.min(k, path.length - 1) - 1];
    const b = path[Math.min(k, path.length - 1)];
    const seg = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const off = (hash(i, seed + 7) - 0.5) * 2 * spread;
    out.push(circ(P(a.x + ((b.x - a.x) * s) / seg - ((b.y - a.y) / seg) * off, a.y + ((b.y - a.y) * s) / seg + ((b.x - a.x) / seg) * off), r, fill, extra));
  }
  return out;
}

/** Nozzle body at `at` pointing to `to`, with the fluid jet and its flow streaks. */
function nozzle(at: Pt, to: Pt, travel: number, fluid: Fill = 'fluid', w = 6): Shape[] {
  const L = Math.hypot(to.x - at.x, to.y - at.y);
  const u = P((to.x - at.x) / L, (to.y - at.y) / L);
  const n = P(-u.y, u.x);
  const back = P(at.x - u.x * 40, at.y - u.y * 40);
  const q = (p: Pt, s: number) => P(p.x + n.x * s, p.y + n.y * s);
  return [
    poly([q(back, w), q(at, w * 0.55), q(at, -w * 0.55), q(back, -w)], 'steel', E(0.9)),
    poly([q(at, w * 0.4), q(to, w * 0.7), q(to, -w * 0.7), q(at, -w * 0.4)], fluid, { op: 0.8 }),
    ...flow([at, to], travel, { stroke: 'velocity', gap: 13, len: 6, w: 1, op: 0.7 }),
  ];
}

/** Power supply box with a title; terminals are the caller's wires. */
const supply = (x: number, y: number, w: number, h: number, title: string, sub?: string): Shape[] => [
  box(x, y, w, h, 'frame', E(1)),
  txt(x + w / 2, y + (sub ? 15 : h / 2 + 4), title, 'middle'),
  ...(sub ? [txt(x + w / 2, y + 28, sub, 'middle', 'note')] : []),
];
const wire = (pts: Pt[]): Shape => line(pts, 'ink', 0.9, { op: 0.8 });

/**
 * Chart panel: axes from 0 (or yMin) to xMax / yMax, labels at the axis ends; `draw` gets the mappings.
 */
function plot(x: number, y: number, w: number, h: number, title: string, ax: { xMax: number; yMin?: number; yMax: number; xl: string; yl: string; x1?: string; y1?: string }, draw: (X: (v: number) => number, Y: (v: number) => number) => Shape[]): Shape[] {
  const gx = x + 38;
  const gy = y + h - 24;
  const gw = w - 54;
  const gh = h - 58;
  const y0 = ax.yMin ?? 0;
  const X = (v: number) => gx + (gw * v) / ax.xMax;
  const Y = (v: number) => gy - (gh * (v - y0)) / (ax.yMax - y0);
  const yz = Y(Math.max(0, y0));
  const out: Shape[] = [
    line([P(gx, gy - gh - 8), P(gx, gy)], 'ink', 0.9),
    line([P(gx, yz), P(gx + gw + 6, yz)], 'ink', 0.9),
    txt(gx - 4, yz + 4, '0', 'end', 'note'),
    txt(gx + gw / 2, gy + 16, ax.xl, 'middle', 'note'),
    txt(gx + 5, gy - gh - 2, ax.yl, 'start', 'note'),
  ];
  if (ax.x1) out.push(line([P(X(ax.xMax), yz - 2), P(X(ax.xMax), yz + 3)], 'ink', 0.8), txt(X(ax.xMax), gy + 16, ax.x1, 'end', 'note'));
  if (ax.y1) out.push(line([P(gx - 3, Y(ax.yMax)), P(gx + 2, Y(ax.yMax))], 'ink', 0.8), txt(gx - 4, Y(ax.yMax) + 4, ax.y1, 'end', 'note'));
  if (y0 < 0) out.push(line([P(gx - 3, Y(y0)), P(gx + 2, Y(y0))], 'ink', 0.8));
  return inset(x, y, w, h, title, [...out, ...draw(X, Y)]);
}

const dot = (c: Pt, fill: Fill = 'force'): Shape => circ(c, 3.6, fill, { stroke: 'bg', w: 1 });

/** Removed volume against time: the slope is the solved removal rate. */
function volumePanel(g: NtValues, time: number, removed: number): Shape[] {
  return plot(PX, P2.y, PW, P2.h, 'Removed volume, slope = MRR', { xMax: g.t, yMax: g.V, xl: 't (min)', yl: 'V (mm³)', x1: fmt(g.t, 3), y1: fmt(g.V, 3) }, (X, Y) => [
    line([P(X(0), Y(0)), P(X(g.t), Y(g.V))], 'velocity', 1.6),
    line([P(X(time), Y(0)), P(X(time), Y(removed))], 'muted', 0.7, { dash: '3 3' }),
    txt(X(g.t), Y(0) - 8, `MRR = ${fmt(g.MRR, 3)} mm³/min`, 'end', 'note'),
    dot(P(X(time), Y(removed))),
  ]);
}

const main = (shapes: Shape[]): Shape => clipTo(rect(0, 0, MW, H), shapes);

// ───────────────────────────── die sinking: EDM and ECM ─────────────────────────────

function sinkMain(g: NtValues, progress: number, ecm: boolean): { shapes: Shape[]; f: ReturnType<typeof sinkFrame> } {
  const f = sinkFrame(g.V, g.t, progress, ecm ? 7 : 4);
  const cx = 236;
  const half = f.bpx / 2;
  const cw = half + f.gap;
  const xL = cx - 1.3 * f.bpx;
  const xR = cx + 1.3 * f.bpx;
  const bot = f.top + f.bpx;
  const Le = 0.85 * f.bpx;
  const eTop = f.face - Le;
  const out: Shape[] = [];
  // tank / tray and the fluid
  out.push(box(22, ecm ? 300 : 150, 8, ecm ? 66 : 216, 'die', E()), box(442, ecm ? 300 : 150, 8, ecm ? 66 : 216, 'die', E()), box(22, 356, 428, 10, 'die', E()));
  if (!ecm) out.push(box(30, 170, 412, 186, 'oil', { op: 0.55 }));
  out.push(box(xL - 18, bot, 2.6 * f.bpx + 36, 12, ecm ? 'rubber' : 'die2', E()), box(xL - 30, bot + 12, 2.6 * f.bpx + 60, 344 - bot, 'die2', E()));
  // work with the cavity (overcut by one gap on each side)
  const cav = [P(xL, f.top), P(cx - cw, f.top), P(cx - cw, f.floor), P(cx + cw, f.floor), P(cx + cw, f.top), P(xR, f.top), P(xR, bot), P(xL, bot)];
  if (ecm) {
    // electrolyte fills the gaps and leaves as a film over the top face
    const film = f.phase === 'machining' ? 4 : 0;
    if (f.depth > 0.5 || film) out.push(poly([P(cx - cw, f.top - film), P(cx - cw, f.floor), P(cx + cw, f.floor), P(cx + cw, f.top - film)], 'fluid', { op: 0.85 }));
    if (film) out.push(box(xL, f.top - film, 2.6 * f.bpx, film, 'fluid', { op: 0.85 }));
  }
  out.push(poly(cav, 'work', E(1.2)));
  if (!ecm && f.phase === 'machining') {
    // recast skin on the eroded faces
    out.push(line([P(cx - cw, f.top), P(cx - cw, f.floor), P(cx + cw, f.floor), P(cx + cw, f.top)], 'heat', 1.4, { op: 0.6 }));
  }
  // electrode / tool
  const toolPts = rect(cx - half, eTop, f.bpx, Le);
  if (ecm) {
    const bore = 5;
    const left = [P(cx - half, eTop), P(cx - bore, eTop), P(cx - bore, f.face), P(cx - half, f.face)];
    const right = [P(cx + bore, eTop), P(cx + half, eTop), P(cx + half, f.face), P(cx + bore, f.face)];
    out.push(box(cx - bore, eTop, 2 * bore, Le, 'fluid', { op: 0.9 }));
    out.push(...sect(left, 'brass', P(cx, f.face)), ...sect(right, 'brass', P(cx, f.face)));
    for (const s of [-1, 1]) out.push(box(s < 0 ? cx - half - 3 : cx + half, eTop, 3, Le - 9, 'rubber', E(0.6)));
    if (f.phase !== 'retract') out.push(...flow([P(cx, eTop - 30), P(cx, f.face)], progress * 900, { gap: 14, len: 6, w: 1.1 }));
    if (f.phase === 'machining') {
      for (const s of [-1, 1]) {
        const path = [P(cx + s * 4, f.face + f.gap / 2), P(cx + s * (half + f.gap / 2), f.face + f.gap / 2), P(cx + s * (half + f.gap / 2), f.top - 2), P(cx + s * (half + 40), f.top - 2), P(s < 0 ? xL - 4 : xR + 4, f.top - 2), P(s < 0 ? xL - 10 : xR + 10, bot + 20)];
        out.push(...flow(path, progress * 900, { gap: 18, len: 6, w: 1, op: 0.8 }));
        out.push(...carried(path.slice(0, 4), progress * 700, 7, 1.4, 'bg', 3 + s, 1.2, { stroke: 'edge', w: 0.5 }));
        out.push(...carried(path.slice(2), progress * 700, 6, 1.6, 'rgb(122 84 52)', 5 + s, 1.5));
      }
    }
  } else {
    out.push(poly(toolPts, 'copper'), hatch(toolPts, P(cx, f.face)), poly(toolPts, 'none', E()));
  }
  out.push(box(cx - 0.32 * f.bpx, eTop - 16, 0.64 * f.bpx, 16, 'die2', E()), box(cx - 15, 0, 30, eTop - 16, 'steel', { cyl: 'y', ...E() }));
  if (!ecm) {
    // side flushing, debris carried up and out of the gap
    const inlet = P(cx - cw - 2, f.top - 3);
    out.push(...nozzle(P(cx - half - 48, f.top - 46), inlet, progress * 700, 'oil'));
    if (f.phase === 'machining') {
      const path = [P(cx - half + 8, f.face + f.gap / 2), P(cx + half + f.gap / 2, f.face + f.gap / 2), P(cx + half + f.gap / 2, f.top - 2), P(cx + half + 34, f.top - 26), P(cx + half + 90, f.top - 34)];
      out.push(...carried(path, progress * 600, 12, 1.3, 'shade', 2, 0.8));
      const n = Math.floor(progress * 240);
      if (mod(progress * 240, 1) < 0.55) {
        const side = hash(n, 2) > 0.82;
        const a = side ? P(cx + (hash(n, 4) > 0.5 ? 1 : -1) * half, lerp(f.top + 2, f.face - 2, hash(n, 3))) : P(cx - half + 6 + hash(n) * (f.bpx - 12), f.face);
        const b = side ? P(a.x + Math.sign(a.x - cx) * f.gap, a.y) : P(a.x, f.floor);
        out.push(glow(b, 9), line(zigzag(a, b, n, 3, 1.2), 'spark', 1.6));
      }
    }
  }
  // supply and wires
  if (ecm) {
    out.push(...supply(14, 16, 128, 38, 'DC supply', 'low voltage, high current'));
    out.push(wire([P(142, 40), P(cx - 15, 40)]), txt(146, 35, '−', 'start', 'title'), wire([P(30, 54), P(30, 88), P(12, 88), P(12, bot + 30), P(xL - 30, bot + 30)]), txt(36, 70, '+', 'start', 'title'));
    out.push(txt(18, 150, `I = ${fmt(g.I, 3)} A`, 'start', 'note'));
  } else {
    out.push(...supply(14, 16, 116, 38, 'Pulse generator', 'servo-controlled gap'));
    out.push(wire([P(130, 26), P(cx - 15, 26)]), wire([P(14, 46), P(8, 46), P(8, bot + 30), P(xL - 30, bot + 30)]));
  }
  // annotation
  const fRate = g.MRR / (f.b * f.b);
  if (f.phase === 'machining') out.push(vec(P(cx + half + 12, 34), P(cx + half + 12, 62), 'velocity'), txt(cx + half + 20, 51, `f = MRR/b² = ${fmt(fRate, 3)} mm/min`, 'start', 'note'));
  out.push(lead(P(cx + half - 4, eTop + Le * 0.45), P(472, clamp(eTop + 20, 108, ecm ? 176 : 140)), ecm ? `Tool (cathode −), b = ${mm(f.b)}` : `Electrode (Cu), b = ${mm(f.b)}`, 'end'));
  out.push(txt(xL + 8, bot - 10, ecm ? 'Workpiece (anode +)' : 'Workpiece', 'start'));
  if (f.depth > 3) out.push(dim(P(cx + cw, f.top), P(cx + cw, f.floor), 12, `z = ${mm(f.depth / f.k)}`));
  if (ecm) {
    out.push(lead(P(cx - half - 1.5, eTop + 16), P(52, eTop - 4 > 66 ? eTop - 4 : 76), 'Insulation', 'start'));
    if (f.phase !== 'retract') out.push(vec(P(cx + 60, eTop - 8), P(cx + 16, eTop - 8), 'velocity'), txt(cx + 64, eTop - 4, 'Electrolyte in', 'start', 'note'));
    out.push(lead(P(xR + 8, bot + 6), P(472, 290), 'Sludge out', 'end'));
  } else {
    out.push(lead(P(60, 190), P(40, 184), 'Dielectric oil', 'start'));
    out.push(lead(P(cx - half - 60, f.top - 54), P(40, 130), 'Flushing', 'start'));
  }
  out.push(...scaleBar(472, 20, f.k, 80));
  return { shapes: out, f };
}

/** One discharge in slow motion: ionisation, plasma channel, collapse, flushing; craters accumulate. */
function sparkPanel(g: NtValues, progress: number): Shape[] {
  const x = PX;
  const y = P1.y;
  const w = PW;
  const yT = y + 46;
  const yW = y + 82;
  const out: Shape[] = [];
  const N = 8;
  const q = clamp(progress, 0, 0.9999) * N;
  const n = Math.floor(q);
  const u = q - n;
  const xs = (i: number) => x + 34 + mod(i * 67, w - 70);
  const xc = xs(n);
  out.push(box(x, yT, w, yW - yT, 'oil', { op: 0.55 }));
  const tool = rect(x - 2, y + 20, w + 4, yT - y - 20);
  out.push(poly(tool, 'copper'), hatch(tool, P(x, yT)), line([P(x, yT), P(x + w, yT)], 'edge', 1.1));
  // work surface with earlier craters, recast skin and HAZ
  const crater = (cx: number, r: number) => arcPts(cx, yW, r, Math.PI, 0, 14).map((p) => P(p.x, yW + (p.y - yW) * -0.55));
  const surf: Pt[] = [P(x - 2, yW)];
  const done = Array.from({ length: n + (u > 0.6 ? 1 : 0) }, (_, i) => i).filter((i) => i > n - 6 || i === n);
  const rC = 9;
  const sorted = [...done].sort((a, b) => xs(a) - xs(b));
  for (const i of sorted) surf.push(...crater(xs(i), rC));
  surf.push(P(x + w + 2, yW));
  const body = [...surf, P(x + w + 2, y + 128), P(x - 2, y + 128)];
  out.push(box(x, yW, w, 9, 'heat', { op: 0.22 }), poly(body, 'work', { op: 0.92 }), line(surf, 'heat', 2, { op: 0.75 }), line(surf, 'edge', 0.8));
  out.push(box(x, yW + 7, w, 8, 'heat', { op: 0.18 }));
  // current pulse
  if (u < 0.15) out.push(line(zigzag(P(xc, yT), P(xc, yT + (yW - yT) * (u / 0.15)), n, 4, 1.5), 'velocity', 0.9, { dash: '2 2' }));
  else if (u < 0.55) {
    const s = (u - 0.15) / 0.4;
    out.push(poly([P(xc - 2 - 4 * s, yT), P(xc + 2 + 4 * s, yT), P(xc + 3 + 6 * s, yW), P(xc - 3 - 6 * s, yW)], { g: 'lin', a: P(xc - 10, 0), b: P(xc + 10, 0), stops: [[0, '#f08a2c', 0.2], [0.5, '#fff6da', 1], [1, '#f08a2c', 0.2]] }));
    out.push(glow(P(xc, yW), 8 + 8 * s), poly(arcPts(xc, yW, 4 + rC * s, 0, Math.PI, 12), 'melt', { op: 0.95 }));
  } else if (u < 0.8) {
    const s = (u - 0.55) / 0.25;
    out.push(circ(P(xc, (yT + yW) / 2), 14 * (1 - s) + 2, 'bg', { stroke: 'edge', w: 0.6, op: 0.6 }));
    for (let i = 0; i < 6; i++) out.push(circ(P(xc + (i - 2.5) * 5 * s * 1.6, yW - 4 - 16 * s * (0.6 + hash(i, n) * 0.6)), 1.5, 'shade'));
  } else {
    const s = (u - 0.8) / 0.2;
    for (let i = 0; i < 6; i++) out.push(circ(P(xc + 20 + s * 60 + i * 6, yW - 8 - hash(i, n) * 14), 1.5, 'shade'));
    out.push(vec(P(x + 12, (yT + yW) / 2), P(x + 44, (yT + yW) / 2), 'velocity', undefined, 1.1));
  }
  // pulse train: voltage and current
  const ty = y + 156;
  const tx = x + 30;
  const tw = w - 44;
  const per = tw / 3;
  const uv: Pt[] = [];
  const ui: Pt[] = [];
  for (let k = 0; k < 3; k++) {
    const a = tx + k * per;
    uv.push(P(a, ty), P(a, ty - 22), P(a + per * 0.15, ty - 22), P(a + per * 0.15, ty - 10), P(a + per * 0.55, ty - 10), P(a + per * 0.55, ty));
    ui.push(P(a + per * 0.15, ty), P(a + per * 0.15, ty - 16), P(a + per * 0.55, ty - 16), P(a + per * 0.55, ty), P(a + per, ty));
  }
  const cur = tx + per * (1 + u);
  out.push(line([P(tx, ty), P(tx + tw, ty)], 'ink', 0.7), line(uv, 'velocity', 1.2), line(ui, 'force', 1.2), line([P(cur, ty - 26), P(cur, ty + 2)], 'muted', 0.8, { dash: '2 2' }));
  out.push(txt(x + 8, ty - 16, 'u', 'start', 'note'), txt(x + 8, ty - 4, 'i', 'start', 'note'), txt(tx + tw, ty - 26, `î = ${fmt(g.I, 3)} A`, 'end', 'note'));
  const lbl = u < 0.15 ? 'ionisation of the dielectric' : u < 0.55 ? 'plasma channel melts a crater' : u < 0.8 ? 'bubble collapses, melt ejected' : 'debris flushed, recast skin left';
  out.push(txt(x + w - 8, yW + 28, lbl, 'end', 'note'), lead(P(x + 20, yW + 3), P(x + 10, yW + 28), 'recast, HAZ', 'start'));
  return inset(x, y, w, P1.h, 'One discharge, slow motion (schematic)', out);
}

function ecmGapPanel(progress: number): Shape[] {
  const x = PX;
  const y = P1.y;
  const w = PW;
  const yT = y + 40;
  const yW = y + 92;
  const out: Shape[] = [box(x, yT, w, yW - yT, 'fluid', { op: 0.8 })];
  const tool = rect(x - 2, y + 18, w + 4, yT - y - 18);
  out.push(poly(tool, 'brass'), hatch(tool, P(x, yT)), line([P(x, yT), P(x + w, yT)], 'edge', 1.1));
  out.push(box(x - 2, yW, w + 4, 22, 'work', E(1.1)));
  // parabolic velocity profile
  const xp = x + 26;
  const prof: Pt[] = [];
  for (let i = 0; i <= 12; i++) {
    const s = i / 12;
    prof.push(P(xp + 34 * 4 * s * (1 - s), lerp(yT, yW, s)));
  }
  out.push(line([P(xp, yT), P(xp, yW)], 'ink', 0.7), line(prof, 'velocity', 1.2));
  for (const s of [0.25, 0.5, 0.75]) out.push(vec(P(xp, lerp(yT, yW, s)), P(xp + 34 * 4 * s * (1 - s), lerp(yT, yW, s)), 'velocity', undefined, 0.9));
  // ions, bubbles and sludge carried by the flow
  const t = progress * 400;
  for (let i = 0; i < 9; i++) {
    const xx = x + 80 + mod(t * 0.6 + i * 19, w - 90);
    const yy = yW - 4 - mod(t * 0.08 + i * 5, 18);
    out.push(circ(P(xx, yy), 2.2, 'heat'), txt(xx + 3, yy - 2, '+', 'start', 'note'));
  }
  for (let i = 0; i < 7; i++) out.push(circ(P(x + 70 + mod(t + i * 31, w - 80), yT + 4 + hash(i) * 6), 2 + hash(i, 2) * 2, 'bg', { stroke: 'edge', w: 0.6 }));
  for (let i = 0; i < 6; i++) out.push(circ(P(x + 120 + mod(t * 0.8 + i * 23, w - 130), lerp(yT + 14, yW - 14, hash(i, 5))), 1.8, 'rgb(122 84 52)'));
  for (let i = 0; i < 5; i++) {
    const xx = x + 110 + i * 26;
    out.push(vec(P(xx, yW - 2), P(xx, yT + 2), 'force', undefined, 0.8));
  }
  out.push(txt(x + w - 6, yT + 11, 'H₂ bubbles at the cathode', 'end', 'note'), txt(x + w - 6, yW + 15, 'anode dissolves atom by atom', 'end', 'note'));
  out.push(txt(x + 8, y + 132, 'anode    M → Mⁿ⁺ + n e⁻', 'start', 'note'), txt(x + 8, y + 145, 'cathode  2H₂O + 2e⁻ → H₂ + 2OH⁻', 'start', 'note'), txt(x + 8, y + 158, 'sludge   Mⁿ⁺ + n OH⁻ → M(OH)ₙ', 'start', 'note'));
  return inset(x, y, w, P1.h, 'Gap between tool (−) and work (+)', out);
}

// ───────────────────────────── travelling-wire EDM ─────────────────────────────

function wireMain(g: NtValues, progress: number): Shape[] {
  const f = wireFrame(progress);
  const xw = WIRE.xw;
  const top = 176;
  const bot = 246;
  const out: Shape[] = [];
  const end = f.plateX + WIRE.plate;
  const hole = f.plateX + WIRE.start - 4;
  // plate: solid left of the start hole, kerf wall beyond the section plane, solid ahead of the wire
  out.push(box(f.plateX, top, hole - 5 - f.plateX, bot - top, 'work', E()));
  out.push(box(hole - 5, top, f.front - hole + 5, bot - top, 'work', { op: 0.42 }));
  const marks: Shape[] = [];
  for (let xx = hole + 6; xx < f.front - 2; xx += 7) marks.push(line([P(xx, top + 2), P(xx, bot - 2)], 'shade', 0.6, { op: 0.5 }));
  out.push(...marks, line([P(hole - 5, top), P(f.front, top)], 'edge', 0.7), line([P(hole - 5, bot), P(f.front, bot)], 'edge', 0.7));
  out.push(box(f.front, top, end - f.front, bot - top, 'work', E()));
  out.push(box(end - 26, bot, 26, 30, 'die2', E()), box(end - 26, top - 12, 26, 12, 'die', E()));
  // heads with guides and coaxial nozzles
  const head = (y0: number, s: 1 | -1): Shape[] => {
    const tip = s > 0 ? top - 10 : bot + 10;
    const body = s > 0 ? rect(xw - 26, y0, 52, tip - 18 - y0) : rect(xw - 22, tip + 18, 44, y0 - tip - 18);
    const cone = s > 0 ? [P(xw - 20, tip - 18), P(xw + 20, tip - 18), P(xw + 6, tip), P(xw - 6, tip)] : [P(xw - 6, tip), P(xw + 6, tip), P(xw + 18, tip + 18), P(xw - 18, tip + 18)];
    return [...sect(body, 'steel', P(xw, tip), 45, 6), ...sect(cone, 'die', P(xw, tip), -45)];
  };
  out.push(...head(98, 1), ...head(326, -1));
  out.push(box(xw - 4, top - 10, 8, 10, 'water', { op: 0.9 }), box(xw - 4, bot, 8, 10, 'water', { op: 0.9 }));
  // wire path: supply spool, upper pulley, down through the work, lower pulley, take-up rolls
  const tLen = lerp(top - 30, 330, f.thread);
  const path = [P(92, 24), P(xw - 12, 24), ...arcPts(xw - 12, 36, 12, -Math.PI / 2, 0, 8), P(xw, tLen)];
  const below = [P(xw, 330), ...arcPts(xw + 12, 330, 12, Math.PI, Math.PI / 2, 8).reverse().reverse(), P(xw + 12, 342), P(330, 342)];
  out.push(circ(P(92, 48), 24, 'steel', { ...E(), ball: true }), circ(P(92, 48), 8, 'frame', E(0.8)), ...rotArrow(P(92, 48), 32, -2.6, -1.6, 'velocity', 1.2));
  out.push(circ(P(xw - 12, 36), 12, 'frame', E(0.9)), circ(P(xw + 12, 330), 12, 'frame', E(0.9)));
  out.push(line(path, 'brass', 3, { cap: 'round' }));
  if (f.thread >= 1) out.push(line(below, 'brass', 3, { cap: 'round' }));
  out.push(...flow(path, f.wireRun, { gap: 30, len: 8, w: 1, stroke: 'edge', op: 0.7 }));
  out.push(circ(P(346, 334), 8, 'steel', E(0.9)), circ(P(346, 350), 8, 'steel', E(0.9)));
  // sparks across the front gap
  if (f.phase === 'machining') {
    for (let i = 0; i < 2; i++) {
      const n = Math.floor(progress * 300) + i * 7;
      const yy = lerp(top + 4, bot - 4, hash(n, 1));
      out.push(glow(P(f.front, yy), 6), line(zigzag(P(xw + 1.5, yy), P(f.front, yy), n, 3, 1), 'spark', 1.4));
    }
    out.push(...flow([P(xw + 7, top - 26), P(xw + 7, bot + 26)], progress * 800, { gap: 16, len: 7, w: 1, op: 0.8 }));
  }
  // annotation
  out.push(lead(P(xw, 78), P(250, 70), 'Wire electrode (brass), runs off the spool', 'start'));
  out.push(lead(P(xw + 22, 120), P(300, 112), 'Upper guide and nozzle', 'start'));
  out.push(lead(P(xw + 4, top - 4), P(300, 150), 'Deionised water', 'start'));
  out.push(lead(P(end - 36, bot - 8), P(470, 294), `Workpiece, h = ${fmt(g.h, 3)} mm`, 'end'));
  if (f.front - hole > 150) out.push(txt(Math.max(12, hole + 10), (top + bot) / 2 + 4, 'kerf wall beyond the section', 'start', 'note'));
  out.push(txt(60, 90, 'Supply spool', 'start', 'note'), txt(330, 366, 'Take-up', 'end', 'note'));
  out.push(lead(P(hole, bot - 8), P(40, 286), 'Start hole', 'start'));
  out.push(vec(P(470, 318), P(430, 318), 'velocity'), txt(470, 334, 'table feed', 'end', 'note'));
  return out;
}

function kerfPanel(g: NtValues, progress: number): Shape[] {
  const x = PX;
  const y = P1.y;
  const w = PW;
  const c = P(x + 128, y + 92);
  const rw = 16;
  // to scale with the wire as far as both can be seen
  const gap = clamp((g.s * rw) / (g.dw / 2), 4, 16);
  const r = rw + gap;
  const out: Shape[] = [];
  const work = [P(x - 2, y + 18), P(x + w + 2, y + 18), P(x + w + 2, y + P1.h + 2), P(x - 2, y + P1.h + 2), P(x - 2, c.y + r), P(c.x, c.y + r), ...arcPts(c.x, c.y, r, Math.PI / 2, -Math.PI / 2, 24), P(x - 2, c.y - r)];
  out.push(box(x, c.y - r, c.x - x, 2 * r, 'water', { op: 0.9 }), poly(work, 'work', E(1)), circ(c, r, 'water', { op: 0.9 }));
  out.push(circ(c, r, 'none', { stroke: 'edge', w: 1 }), box(x, c.y - r - 1, c.x - x, 2, 'edge', { op: 0 }));
  out.push(circ(c, rw, 'brass', { ...E(1), ball: true }), axis(P(c.x - rw - 10, c.y), P(c.x + rw + 10, c.y)), axis(P(c.x, c.y - rw - 10), P(c.x, c.y + rw + 10)));
  const n = Math.floor(progress * 200);
  for (let i = 0; i < 3; i++) {
    const a = (hash(n + i * 13, 2) - 0.5) * Math.PI * 0.95;
    const p0 = P(c.x + rw * Math.cos(a), c.y + rw * Math.sin(a));
    const p1 = P(c.x + r * Math.cos(a), c.y + r * Math.sin(a));
    out.push(glow(p1, 6), line([p0, p1], 'spark', 1.4));
  }
  out.push(dim(P(c.x - 104, c.y - r), P(c.x - 104, c.y + r), 10, `b = ${fmt(g.b, 3)} mm`), dim(P(c.x - rw, c.y + r + 22), P(c.x + rw, c.y + r + 22), 0.1, `d_w = ${fmt(g.dw, 3)} mm`));
  out.push(lead(P(c.x + r - 2, c.y - 10), P(x + w - 8, y + 34), `spark gap s = ${fmt(g.s, 3)} mm`, 'end'), vec(P(c.x + 40, y + P1.h - 14), P(c.x + 80, y + P1.h - 14), 'velocity'), txt(c.x + 36, y + P1.h - 10, 'wire path in the work', 'end', 'note'));
  return inset(x, y, w, P1.h, 'Plan view at the wire (enlarged)', out);
}

// ───────────────────────────── electrochemical grinding ─────────────────────────────

function ecgMain(progress: number): Shape[] {
  const f = ecgFrame(progress);
  const c = P(ECG.xc, ECG.yc);
  const xEnd = f.xLeft + ECG.len;
  const yB = f.yTop + 64;
  const out: Shape[] = [box(20, yB + 26, 440, 14, 'frame', E())];
  out.push(box(f.xLeft - 10, yB + 6, ECG.len + 20, 20, 'die2', E()), box(f.xLeft, yB, ECG.len, 6, 'rubber', E(0.7)));
  const xs = Array.from({ length: 121 }, (_, i) => lerp(f.xLeft, xEnd, i / 120));
  const surf = xs.map((xx) => P(xx, ecgSurface(f, xx)));
  // electrolyte carried into the gap by the wheel
  if (f.phase === 'machining') out.push(poly([...arcPts(c.x, c.y, ECG.R + ECG.gap + 1, Math.PI / 2 - 0.02, Math.atan2(f.yTop - c.y, f.half) + 0.05, 20), P(c.x + f.half + 30, f.yTop - 2), P(c.x + f.half + 30, f.yTop)], 'fluid', { op: 0.9 }));
  out.push(poly([P(f.xLeft, yB), ...surf, P(xEnd, yB)], 'work', E(1.2)));
  const g0 = f.xLeft;
  const g1 = Math.min(xEnd, ECG.xc);
  if (g1 - g0 > 1) out.push(line([P(g0, f.yg), P(g1, f.yg)], 'fresh', 2.2));
  out.push(...wheel(c, ECG.R, f.angle, { fill: 'wheel' }), ...rotArrow(c, ECG.R * 0.62, -2.4, -1.3));
  // brush on the spindle and the supply
  const hub = ECG.R * 0.42;
  out.push(box(c.x - 7, c.y - hub - 14, 14, 14, 'graphite', E(0.9)));
  out.push(...supply(330, 14, 130, 38, 'DC supply', 'electrolytic current'), wire([P(330, 26), P(c.x, 26), P(c.x, c.y - hub - 14)]), txt(324, 22, '−', 'end', 'title'));
  out.push(wire([P(460, 40), P(476, 40), P(476, yB + 33), P(460, yB + 33)]), txt(468, 34, '+', 'middle', 'title'));
  out.push(...nozzle(P(c.x + f.half + 70, f.yTop - 66), P(c.x + f.half + 6, f.yTop - 6), progress * 700));
  out.push(vec(P(420, yB + 56), P(380, yB + 56), 'velocity'), txt(374, yB + 60, 'table feed', 'end', 'note'));
  out.push(lead(P(c.x - ECG.R * 0.72, c.y - ECG.R * 0.5), P(16, 26), 'Metal-bonded diamond wheel (−)', 'start'));
  out.push(lead(P(c.x + 7, c.y - hub - 8), P(c.x + 70, 76), 'Brush', 'start'));
  out.push(lead(P(c.x + f.half + 40, f.yTop - 38), P(470, f.yTop - 90), 'Electrolyte', 'end'));
  out.push(txt(Math.min(xEnd, MW) - 10, yB - 10, 'Workpiece (anode +)', 'end'));
  out.push(lead(P(f.xLeft + 30, yB + 3), P(24, yB + 58), 'Insulation', 'start'));
  out.push(txt(c.x, c.y - ECG.R - 10, 'V (slow motion)', 'middle', 'note'));
  return out;
}

function ecgGapPanel(progress: number): Shape[] {
  const x = PX;
  const y = P1.y;
  const w = PW;
  const yB = y + 66;
  const gp = 16;
  const yW = yB + gp;
  const out: Shape[] = [box(x, yB, w, gp, 'fluid', { op: 0.85 }), box(x - 2, y + 22, w + 4, yB - y - 22, 'steel', E(1)), box(x - 2, yW, w + 4, 40, 'work', E(1))];
  const t = progress * 520;
  for (let i = 0; i < 9; i++) {
    const xx = x + mod(i * 31 - t, w + 40) - 20;
    out.push(poly([P(xx - 7, yB - 6), P(xx + 7, yB - 6), P(xx + 5, yB + gp - 0.5), P(xx - 4, yB + gp - 0.5)], DIAMOND, E(0.8)));
  }
  for (let i = 0; i < 8; i++) {
    const xx = x + 18 + i * 30;
    out.push(vec(P(xx, yW - 1), P(xx, yB + 1), 'force', undefined, 0.8));
  }
  out.push(vec(P(x + w - 30, y + 34), P(x + w - 70, y + 34), 'velocity'), txt(x + w - 76, y + 38, 'V', 'end', 'note'));
  out.push(lead(P(x + 40, y + 40), P(x + 8, y + 36), 'metal bond (−)', 'start'));
  out.push(txt(x + w - 8, yW + 14, 'work (+), dissolved under the gap', 'end', 'note'));
  out.push(txt(x + 8, y + 136, 'grains insulate and keep the gap', 'start', 'note'), txt(x + 8, y + 149, '≈ 90 % electrolytic, ≈ 10 % abrasive', 'start', 'note'));
  return inset(x, y, w, P1.h, 'Gap held by protruding grains', out);
}

// ───────────────────────────── chemical machining ─────────────────────────────

function cmMain(g: NtValues, progress: number): { shapes: Shape[]; f: ReturnType<typeof etchFrame> } {
  const f = etchFrame(g.d, g.Ef, g.t, progress);
  const k = f.k;
  const x0 = 52;
  const top = 200;
  const T = (1.6 * g.d + 0.5) * k;
  const Lp = 380;
  const xc = x0 + Lp / 2;
  const half = 2 * g.d * k;
  const tm = 4 * f.coat * f.demask;
  const D = f.depth * k;
  const U = f.under * k;
  const out: Shape[] = [];
  // the part hangs on two hooks; it is lifted out of the cleaning tank and later lowered into the etchant (seen from the part)
  const tank = (deep: number, etchant: boolean): Shape[] => {
    if (deep <= 0) return [];
    const y = 240 * (1 - deep);
    return [box(30, 160 + y, 412, 196, 'fluid', { op: etchant ? 0.6 : 0.35 }), line([P(30, 160 + y), P(442, 160 + y)], 'fluid', 1.2), box(22, 140 + y, 8, 226, 'die', E()), box(442, 140 + y, 8, 226, 'die', E()), box(22, 356 + y, 428, 10, 'die', E())];
  };
  out.push(...tank(f.clean, false), ...tank(f.dip, true));
  const hooks = [x0 + 16, x0 + Lp - 16];
  out.push(box(xc - 7, 0, 14, 62, 'steel', { cyl: 'y', ...E(0.8) }), box(hooks[0] - 8, 60, hooks[1] - hooks[0] + 16, 8, 'steel', E(0.8)), ...hooks.map((x) => line([P(x, 68), P(x, top + 8)], 'edge', 1.6)));
  // plate with the pocket: quarter ellipses centred on the mask edges
  const wallL = arcPts(xc - half, top, 1, Math.PI, Math.PI / 2, 16).map((_, i, a) => {
    const th = (i / (a.length - 1)) * (Math.PI / 2);
    return P(xc - half - U * Math.cos(th), top + D * Math.sin(th));
  });
  const wallR = wallL.map((q) => P(2 * xc - q.x, q.y)).reverse();
  const plate = D > 0.2 ? [P(x0, top), ...wallL, ...wallR, P(x0 + Lp, top), P(x0 + Lp, top + T), P(x0, top + T)] : rect(x0, top, Lp, T);
  out.push(poly(plate, 'work', E(1.2)));
  for (const x of hooks) out.push(circ(P(x, top + 8), 3.4, 'steel', E(0.8)));
  // maskant: all round except the scribed opening (peeled strip lifts away)
  if (tm > 0.2) {
    const strip = f.stage >= 3 || f.scribe >= 1 ? 0 : 1;
    const lift = f.stage === 2 ? Math.max(0, (f.scribe - 0.55) / 0.45) : 0;
    const M: Fill = 'rgb(214 160 64)';
    out.push(box(x0 - tm, top - tm, xc - half - x0 + tm, tm, M, E(0.6)), box(xc + half, top - tm, x0 + Lp - xc - half + tm, tm, M, E(0.6)));
    out.push(box(x0 - tm, top + T, Lp + 2 * tm, tm, M, E(0.6)), box(x0 - tm, top, tm, T, M, E(0.6)), box(x0 + Lp, top, tm, T, M, E(0.6)));
    if (strip) out.push(box(xc - half, top - tm - lift * 26, 2 * half, tm, M, { ...E(0.6), op: 1 - lift * 0.7 }));
    if (f.stage === 2) {
      const kx = lerp(xc - half - 20, xc + half + 20, Math.min(1, f.scribe / 0.55));
      out.push(poly([P(kx, top - 2), P(kx - 6, top - 26), P(kx + 4, top - 30)], 'tool', E(0.8)), line([P(kx + 4, top - 30), P(kx + 30, top - 74)], 'steel', 4));
      for (const s of [-1, 1]) if ((s < 0 && kx > xc - half) || (s > 0 && kx > xc + half)) out.push(line([P(xc + s * half, top - tm), P(xc + s * half, top)], 'edge', 1));
      out.push(lead(P(kx - 3, top - 14), P(150, 120), 'Scribe knife', 'start'));
    }
    out.push(lead(P(x0 + 60, top - tm / 2), P(80, 150), 'Maskant (thickness enlarged)', 'start'));
  }
  if (f.dip > 0.99) {
    const t = progress * 500;
    for (let i = 0; i < 8; i++) {
      const xx = xc - half + (2 * half * (i + 0.5)) / 8;
      const yy = top + D - 3 - mod(t * 0.3 + i * 23, Math.max(10, D + 40));
      out.push(circ(P(xx + Math.sin(i + t * 0.02) * 2, yy), 1.8, 'bg', { stroke: 'edge', w: 0.5, op: 0.8 }));
    }
    out.push(...flow([P(40, 330), P(430, 330)], t, { gap: 30, len: 10, w: 1, op: 0.6 }), ...flow([P(430, 175), P(40, 175)], t, { gap: 30, len: 10, w: 1, op: 0.6 }));
    out.push(lead(P(386, 185), P(406, 128), 'Etchant', 'end'));
  }
  if (f.clean > 0.99) out.push(lead(P(386, 185), P(406, 128), 'Cleaning bath', 'end'));
  out.push(txt(x0 + 10, top + T - 8, 'Workpiece', 'start'));
  if (D > 4) {
    out.push(dim(P(xc + half + 8, top), P(xc + half + 8, top + D), -10, ''), txt(xc + half + 22, top + D / 2 + 4, `d = ${mm(f.depth)}`, 'start'));
  }
  if (U > 3) out.push(dim(P(xc - half - U, top - 12), P(xc - half, top - 12), 0.1, `u = ${mm(f.under)}`));
  out.push(dim(P(xc - half, top + T + 22), P(xc + half, top + T + 22), 0.1, `mask opening ${mm(4 * g.d)}`));
  out.push(axis(P(xc, top - 50), P(xc, top + T + 30)), ...scaleBar(472, 26, k, 90));
  return { shapes: out, f };
}

function undercutPanel(g: NtValues, f: ReturnType<typeof etchFrame>): Shape[] {
  const x = PX;
  const y = P1.y;
  const w = PW;
  const ext = Math.max(g.d, g.u);
  const k = 100 / ext;
  const xe = x + 40 + g.u * k + 26;
  const top = y + 44;
  const out: Shape[] = [];
  const ell = (dd: number, uu: number) => Array.from({ length: 21 }, (_, i) => {
    const th = (i / 20) * (Math.PI / 2);
    return P(xe - uu * k * Math.cos(th), top + dd * k * Math.sin(th));
  });
  const wall = ell(f.depth, f.under);
  const body = [P(x - 2, top), ...(f.depth > 0 ? wall : [P(xe, top)]), P(x + w + 2, top + f.depth * k), P(x + w + 2, y + P1.h + 2), P(x - 2, y + P1.h + 2)];
  out.push(box(x, y + 18, w, top - y - 18, 'fluid', { op: f.stage === 3 ? 0.5 : 0.15 }), poly(body, 'work', E(1.1)));
  for (const s of [0.25, 0.5, 0.75]) if (f.ue > s) out.push(line(ell(g.d * s, g.u * s), 'muted', 0.8, { dash: '3 2' }));
  if (f.demask > 0 && f.coat > 0) out.push(box(x - 2, top - 6, xe - x + 2, 6, 'rgb(214 160 64)', E(0.7)));
  if (f.depth > 0) {
    out.push(dim(P(xe - f.under * k, top - 14), P(xe, top - 14), 0.1, `u = ${mm(f.under)}`));
    out.push(dim(P(xe + 10, top), P(xe + 10, top + f.depth * k), -8, `d = ${mm(f.depth)}`));
  }
  out.push(txt(x + w - 8, y + P1.h - 10, `E_f = u / d = ${fmt(g.Ef, 3)}; dashed: t/4, t/2, 3t/4`, 'end', 'note'));
  return inset(x, y, w, P1.h, 'Undercut below the maskant edge', out);
}

// ───────────────────────────── water and abrasive water jet ─────────────────────────────

function jetMain(g: NtValues, progress: number, abrasive: boolean): Shape[] {
  const f = traverseFrame(progress);
  const top = 226;
  const bot = abrasive ? 296 : 280;
  const x0 = TRAV.x0;
  const lag = abrasive ? 26 : 16;
  const out: Shape[] = [box(30, 300, 8, 66, 'die', E()), box(452, 300, 8, 66, 'die', E()), box(30, 358, 430, 8, 'die', E()), box(38, 322, 414, 36, 'water', { op: 0.9 })];
  for (let xx = 70; xx < 440; xx += 56) out.push(box(xx, Math.max(bot, 300) - (bot < 300 ? 300 - bot : 0), 8, 322 - bot, 'die2', E(0.8)));
  const front = (s: number) => f.x - lag * s * s;
  const cutDepth = f.phase === 'pierce' ? f.pierce : 1;
  const yCut = top + (bot - top) * cutDepth;
  out.push(box(50, top, x0 - 2 - 50, bot - top, 'work', E()));
  const ss = Array.from({ length: 13 }, (_, i) => i / 12);
  if (f.phase === 'pierce') {
    out.push(box(x0 - 2, top, 4, yCut - top, 'water', { op: 0.9 }), box(x0 + 2, top, 438 - x0, bot - top, 'work', E()), box(x0 - 2, yCut, 4, bot - yCut, 'work'));
  } else {
    const fr = ss.map((s) => P(front(s), lerp(top, bot, s)));
    out.push(poly([P(x0 - 2, top), ...fr, P(x0 - 2, bot)], 'work', { op: 0.42 }));
    for (let xs = x0 + 12; xs < f.x - 4; xs += 12) out.push(line(ss.map((s) => P(xs - lag * s * s * (abrasive ? 1.1 : 1), lerp(top, bot, s))).filter((q) => q.x > x0), 'shade', 0.6, { op: abrasive ? 0.7 : 0.5 }));
    out.push(line([P(x0 - 2, top), P(f.x, top)], 'edge', 0.7), line([P(x0 - 2, bot), P(front(1), bot)], 'edge', 0.7));
    out.push(poly([...fr, P(440, bot), P(440, top)], 'work', E()));
  }
  // cutting head
  const hx = f.x;
  const exitY = abrasive ? 212 : 204;
  out.push(box(hx - 7, 0, 14, 92, 'steel', { cyl: 'y', ...E() }));
  if (abrasive) {
    const body = [P(hx - 24, 92), P(hx + 24, 92), P(hx + 24, 132), P(hx - 24, 132)];
    out.push(...sect([P(hx - 24, 92), P(hx - 5, 92), P(hx - 5, 104), P(hx - 9, 108), P(hx - 9, 126), P(hx - 24, 126)], 'die', P(hx, 92)), ...sect([P(hx + 5, 92), P(hx + 24, 92), P(hx + 24, 126), P(hx + 9, 126), P(hx + 9, 108), P(hx + 5, 104)], 'die', P(hx, 92)));
    out.push(box(hx - 9, 108, 18, 18, 'water', { op: 0.6 }), box(hx - 5, 98, 10, 6, DIAMOND, E(0.7)));
    // abrasive feed from the side port
    const feed = [P(hx + 90, 40), P(hx + 30, 100), P(hx + 6, 116)];
    out.push(line([P(hx + 96, 46), P(hx + 30, 112)], 'steel', 10), line(feed.slice(0, 2), 'edge', 0.6), ...(f.phase === 'stop' ? [] : carried(feed, progress * 500, 10, 1.6, 'rgb(150 70 60)', 4, 2.5)));
    out.push(...sect([P(hx - 12, 126), P(hx - 3, 126), P(hx - 3, exitY), P(hx - 9, exitY)], 'tool', P(hx, 126), 45, 4.6), ...sect([P(hx + 3, 126), P(hx + 12, 126), P(hx + 9, exitY), P(hx + 3, exitY)], 'tool', P(hx, 126), 45, 4.6));
    void body;
  } else {
    out.push(...sect([P(hx - 22, 92), P(hx - 3, 92), P(hx - 3, exitY), P(hx - 10, exitY), P(hx - 22, 160)], 'die', P(hx, 92)), ...sect([P(hx + 3, 92), P(hx + 22, 92), P(hx + 22, 160), P(hx + 10, exitY), P(hx + 3, exitY)], 'die', P(hx, 92)));
    out.push(box(hx - 3, 92, 6, 60, 'water', { op: 0.85 }), box(hx - 5, 152, 10, 6, DIAMOND, E(0.7)));
  }
  // jet: stand-off, through the cut front, spray into the catcher
  const jetPath = f.phase === 'pierce' ? [P(hx, exitY), P(hx, yCut)] : [P(hx, exitY), P(hx, top), ...ss.map((s) => P(front(s), lerp(top, bot, s))), P(front(1) - 10, 330)];
  const on = f.phase !== 'stop'; // the jet is shut off at the end of the cut
  if (on) out.push(line(jetPath, 'fluid', abrasive ? 5 : 3.5, { cap: 'round', op: 0.95 }), ...flow(jetPath, progress * 1600, { gap: 12, len: 6, w: 1, op: 0.9 }));
  if (on && abrasive) out.push(...carried(jetPath, progress * 1400, 12, 1.4, 'rgb(150 70 60)', 9, 0.8));
  if (f.phase === 'cut') out.push(...swarf(P(front(1), bot + 2), Math.PI / 2 + 0.35, progress * 40, { n: 10, speed: 40, spread: 0.5, g: 10, stroke: 'velocity' }));
  // annotation
  const sd = hx < 250 ? 1 : -1;
  const an = sd > 0 ? 'start' : 'end';
  out.push(lead(P(hx + sd * 7, 40), P(hx + sd * 50, 26), abrasive ? 'High-pressure water' : `High-pressure water, p = ${fmt(g.p, 3)} MPa`, an));
  if (abrasive) {
    out.push(lead(P(hx + sd * 5, 101), P(hx + sd * 62, 150), 'Orifice (jewel)', an));
    out.push(hx < 250 ? lead(P(hx + 60, 72), P(hx + 104, 92), 'Abrasive (garnet)', 'start') : lead(P(hx + 80, 54), P(Math.min(476, hx + 130), 16), 'Abrasive (garnet)', 'end'));
    out.push(lead(P(hx + sd * 10, 170), P(hx + sd * 62, 178), 'Focusing tube', an));
  } else {
    out.push(lead(P(hx + sd * 5, 155), P(hx + sd * 50, 140), 'Sapphire orifice', an));
    if (on) out.push(lead(P(hx + sd * 2, exitY + 10), P(hx + sd * 50, exitY - 6), `Jet, v_j = ${fmt(g.vj, 3)} m/s`, an));
  }
  out.push(txt(436, bot - 8, 'Workpiece', 'end'), txt(250, 352, 'Catcher (water)', 'middle', 'note'));
  if (f.phase === 'cut') out.push(vec(P(hx - 34, top - 14), P(hx - 6, top - 14), 'velocity'), txt(hx - 38, top - 10, abrasive ? 'traverse' : `v = ${fmt(g.vf, 3)} m/min`, 'end', 'note'));
  return out;
}

/** Converging nozzle, flow left to right: p falls to 0 while v rises to v_j (Bernoulli with c_v). */
function orificePanel(g: NtValues, progress: number): Shape[] {
  const x = PX;
  const y = P1.y;
  const w = PW;
  const yc = y + 108;
  const xa = x + 20;
  const xo = x + 150;
  const half = (xx: number) => (xx < xo - 40 ? 22 : xx < xo ? lerp(22, 4, (xx - xo + 40) / 40) : 4);
  const xs = Array.from({ length: 41 }, (_, i) => lerp(xa, xo + 8, i / 40));
  const up = xs.map((xx) => P(xx, yc - half(xx)));
  const dn = xs.map((xx) => P(xx, yc + half(xx)));
  const out: Shape[] = [poly([...up, ...[...dn].reverse()], 'water', { op: 0.9 })];
  out.push(poly([...up, P(xo + 8, yc - 30), P(xa, yc - 30)], 'die', E()), poly([...dn, P(xo + 8, yc + 30), P(xa, yc + 30)], 'die', E()));
  out.push(box(xo + 8, yc - 2, x + w - xo - 8, 4, 'fluid'), axis(P(xa, yc), P(x + w - 4, yc)));
  // particles move at the local speed v = v_j·(A_o/A)
  const t = mod(progress * 6, 1);
  for (let i = 0; i < 5; i++) {
    let s = xa + 4 + (i * 26 + t * 26);
    let v = 0;
    for (let k = 0; k < 30; k++) v = 4 / half(s) + 0 * k;
    s = Math.min(x + w - 6, s + (s > xo - 40 ? (s - xo + 40) * 2.4 * t : 0));
    out.push(circ(P(s, yc + (i % 2 ? 6 : -6) * Math.min(1, half(s) / 22)), 1.8, 'velocity'));
    void v;
  }
  // p and v along the axis
  const gy = y + 66;
  const gh = 36;
  const pl = xs.map((xx) => P(xx, gy - gh * (1 - (4 / half(xx)) ** 2)));
  const vl = xs.map((xx) => P(xx, gy - gh * (4 / half(xx))));
  out.push(line([P(xa, gy), P(x + w - 8, gy)], 'ink', 0.7), line([...pl, P(x + w - 8, gy)], 'force', 1.5), line([...vl, P(x + w - 8, gy - gh)], 'velocity', 1.5));
  out.push(txt(xa + 2, gy - gh - 4, `p = ${fmt(g.p, 3)} MPa`, 'start', 'note'), txt(x + w - 8, gy - gh - 4, `v_j = ${fmt(g.vj, 3)} m/s`, 'end', 'note'));
  out.push(txt(x + w - 8, y + P1.h - 8, `v_j = c_v √(2p/ρ), c_v = ${fmt(g.cv, 3)}`, 'end', 'note'));
  return inset(x, y, w, P1.h, 'Orifice: pressure turns into jet speed', out);
}

function cutLengthPanel(g: NtValues, u: number): Shape[] {
  const tt = g.t * u;
  return plot(PX, P2.y, PW, P2.h, 'Cut length, slope = traverse speed', { xMax: g.t, yMax: g.L, xl: 't (min)', yl: 's (mm)', x1: fmt(g.t, 3), y1: fmt(g.L, 3) }, (X, Y) => [
    line([P(X(0), Y(0)), P(X(g.t), Y(g.L))], 'velocity', 1.6),
    txt(X(g.t * 0.5) + 8, Y(g.L * 0.5) + 14, `v = ${fmt(g.vf, 3)} m/min`, 'start', 'note'),
    dot(P(X(tt), Y(g.L * u))),
  ]);
}

function kerfTaperPanel(progress: number): Shape[] {
  const x = PX;
  const y = P1.y;
  const w = PW;
  const xc = x + w / 2;
  const top = y + 48;
  const bot = y + 140;
  const wt = 14;
  const wb = 7;
  const out: Shape[] = [];
  const ys = Array.from({ length: 25 }, (_, i) => lerp(top, bot, i / 24));
  const edgeX = (yy: number, s: number) => xc + s * (lerp(wt, wb, (yy - top) / (bot - top)) + (yy > lerp(top, bot, 0.55) ? Math.sin(yy * 0.9) * 1.6 : 0));
  out.push(poly([P(x - 2, top), ...ys.map((yy) => P(edgeX(yy, -1), yy)), P(x - 2, bot)], 'work', E(1)), poly([P(x + w + 2, top), ...ys.map((yy) => P(edgeX(yy, 1), yy)), P(x + w + 2, bot)], 'work', E(1)));
  if (progress < TRAV.stop) out.push(box(xc - 6, y + 20, 12, top - y - 20, 'fluid', { op: 0.9 }), ...carried([P(xc, y + 20), P(xc, bot + 20)], progress * 900, 10, 1.6, 'rgb(150 70 60)', 3, 3));
  out.push(line([P(x + 8, lerp(top, bot, 0.55)), P(x + w - 8, lerp(top, bot, 0.55))], 'muted', 0.7, { dash: '3 3' }));
  out.push(txt(x + 8, top + 18, 'smooth zone', 'start', 'note'), txt(x + 8, bot - 8, 'rough zone, striations', 'start', 'note'));
  out.push(dim(P(xc - wt, top - 8), P(xc + wt, top - 8), 0.1, ''), txt(xc + wt + 6, top - 10, 'top kerf', 'start', 'note'), txt(xc + wb + 8, bot + 14, 'exit narrower: taper', 'start', 'note'));
  return inset(x, y, w, P1.h, 'Section across the kerf (enlarged)', out);
}

function particlePanel(progress: number): Shape[] {
  const s = mod(progress * 5, 1);
  const vw = (u: number) => 1 - 0.18 * u;
  const vp = (u: number) => 0.82 * (1 - Math.exp(-4 * u));
  const us = Array.from({ length: 41 }, (_, i) => i / 40);
  return plot(PX, P2.y, PW, P2.h, 'Speeds along the focusing tube (qualitative)', { xMax: 1, yMax: 1.1, xl: 'distance along the tube', yl: 'v / v_j' }, (X, Y) => [
    line(us.map((u) => P(X(u), Y(vw(u)))), 'velocity', 1.5),
    line(us.map((u) => P(X(u), Y(vp(u)))), 'force', 1.5),
    txt(X(0.55), Y(vw(0.55)) - 6, 'water', 'start', 'note'),
    txt(X(0.6), Y(vp(0.6)) + 14, 'garnet particle', 'start', 'note'),
    ...(progress < TRAV.stop ? [dot(P(X(s), Y(vp(s))))] : []),
  ]);
}

// ───────────────────────────── ultrasonic machining ─────────────────────────────

function usmMain(progress: number): Shape[] {
  const f = usmFrame(progress);
  const cx = 236;
  const tw = 128;
  const top = USM.top;
  const bot = top + 86;
  const gd = USM.grain;
  const out: Shape[] = [box(60, bot, 352, 14, 'die2', E()), box(40, bot + 14, 392, 12, 'frame', E())];
  const cw = tw / 2 + gd + 1;
  const cav = [P(70, top), P(cx - cw, top), P(cx - cw, f.floor), P(cx + cw, f.floor), P(cx + cw, top), P(402, top), P(402, bot), P(70, bot)];
  out.push(poly([P(110, top - 7), P(362, top - 7), P(362, top), P(cx + cw, top), P(cx + cw, f.floor), P(cx - cw, f.floor), P(cx - cw, top), P(110, top)], 'slurry', { op: 0.9 }));
  out.push(poly(cav, 'work', E(1.2)));
  // grains on the floor and in the side gaps
  for (let i = 0; i < 20; i++) {
    const xx = cx - tw / 2 + 2 + (i * (tw - 4)) / 19;
    out.push(circ(P(xx, f.floor - gd / 2), gd / 2, 'rgb(90 90 96)', { stroke: 'edge', w: 0.4 }));
  }
  for (let i = 0; i < 10; i++) out.push(circ(P(120 + i * 25 + hash(i) * 8, top - 3.5), 1.8, 'rgb(90 90 96)'));
  // acoustic head: transducer, horn (stretches with the tip), tool
  const mean = f.face + f.osc;
  const tipY = f.face - 24;
  const hornTop = mean - 24 - 92;
  const hw = (s: number) => 38 * Math.pow(16 / 38, s);
  const ss = Array.from({ length: 13 }, (_, i) => i / 12);
  const horn = [...ss.map((s) => P(cx - hw(s), lerp(hornTop, tipY, s))), ...ss.map((s) => P(cx + hw(s), lerp(hornTop, tipY, s))).reverse()];
  out.push(...sect(horn, 'steel', P(cx, hornTop), 45, 6));
  const tool = rect(cx - tw / 2, f.face - 24, tw, 24);
  out.push(...sect(tool, 'die2', P(cx, f.face), -45));
  const tr = rect(cx - 60, hornTop - 44, 120, 44);
  out.push(box(cx - 60, hornTop - 44, 120, 44, 'frame', E()));
  for (let i = 0; i < 9; i++) out.push(line([P(cx - 50 + i * 12.5, hornTop - 38), P(cx - 50 + i * 12.5, hornTop - 6)], 'copper', 3));
  void tr;
  out.push(box(cx - 12, 0, 24, Math.max(0, hornTop - 44), 'steel', { cyl: 'y', ...E() }));
  const pressed = f.phase === 'machining' ? clamp(Math.min(f.u, 1 - f.u) / 0.025, 0, 1) : 0;
  if (pressed > 0) out.push(group([vec(P(cx + 44, hornTop - 82), P(cx + 44, hornTop - 50), 'force'), txt(cx + 50, hornTop - 66, 'static feed force', 'start', 'note')], { op: pressed }));
  // slurry supply
  out.push(...nozzle(P(70, 170), P(112, top - 8), progress * 600, 'slurry'));
  // annotation
  out.push(lead(P(cx - 60, hornTop - 30), P(cx - 90, hornTop - 50), 'Transducer, 20 kHz', 'end'));
  out.push(lead(P(cx + hw(0.3), lerp(hornTop, tipY, 0.3)), P(cx + 62, Math.min(164, lerp(hornTop, tipY, 0.3) - 2)), 'Horn (concentrator)', 'start'));
  out.push(lead(P(cx + tw / 2 - 6, f.face - 14), P(470, Math.min(206, f.face - 34)), 'Tool (form of the cavity)', 'end'));
  out.push(lead(P(330, top - 4), P(470, 236), 'Abrasive slurry', 'end'));
  out.push(lead(P(62, 176), P(14, 198), 'Slurry feed', 'start'));
  out.push(txt(78, bot - 10, 'Brittle workpiece', 'start'));
  if (f.floor - top > 4) out.push(dim(P(cx + cw, top), P(cx + cw, f.floor), 12, 'depth'));
  return out;
}

function usmGapPanel(progress: number): Shape[] {
  const f = usmFrame(progress);
  const x = PX;
  const y = P1.y;
  const w = PW;
  const yW = y + 116;
  const gd = 14;
  const A = 12;
  const works = f.phase === 'machining';
  const face = Math.max(y + 52, yW - gd - A * (1 - Math.cos(f.th)) - (f.lift * gd) / USM.grain);
  const out: Shape[] = [box(x, face, w, yW - face, 'slurry', { op: 0.9 })];
  const tool = rect(x - 2, face - 32, w + 4, 32);
  out.push(...sect(tool, 'die2', P(x, face), -45));
  const pits = (xx: number) => Math.max(0, 3 - Math.abs(xx) * 0.6);
  const xs = Array.from({ length: 101 }, (_, i) => lerp(x - 2, x + w + 2, i / 100));
  const gx = (i: number) => x + 22 + i * 30;
  const surf = xs.map((xx) => P(xx, yW + Math.max(...[0, 1, 2, 3, 4, 5, 6].map((i) => pits(xx - gx(i))))));
  out.push(poly([...surf, P(x + w + 2, y + P1.h + 2), P(x - 2, y + P1.h + 2)], 'work', E(1)));
  const hit = works && Math.cos(f.th) > 0.96;
  for (let i = 0; i < 7; i++) {
    const c = P(gx(i), yW - gd / 2 + 2);
    out.push(poly([P(c.x - 7, c.y - 2), P(c.x - 2, c.y - 7), P(c.x + 6, c.y - 5), P(c.x + 7, c.y + 3), P(c.x, c.y + 5), P(c.x - 5, c.y + 4)], 'rgb(90 90 96)', E(0.6)));
    if (hit) for (let j = 0; j < 3; j++) out.push(poly([P(c.x - 9 - j * 3, yW + 1), P(c.x - 12 - j * 4, yW - 3 - j), P(c.x - 8 - j * 3, yW - 2)], 'work', E(0.5)));
  }
  if (works) out.push(dim(P(x + w - 16, yW - gd - 2 * A), P(x + w - 16, yW - gd), -6, '2a'));
  out.push(lead(P(gx(1), yW - gd + 2), P(x + 40, works ? y + 32 : y + 68), 'abrasive grain', 'start'), txt(x + 8, y + P1.h - 6, hit ? 'impact: grains chip the brittle work' : works ? 'tool lifts, fresh slurry flows in' : 'tool clear of the work', 'start', 'note'));
  return inset(x, y, w, P1.h, 'Tool face, grains and work (enlarged)', out);
}

function usmWavePanel(progress: number): Shape[] {
  const f = usmFrame(progress);
  const per = 50; // µs
  const tNow = mod(f.th / TAU, 3) * per;
  const ts = Array.from({ length: 121 }, (_, i) => (i / 120) * 3 * per);
  const a = USM.a * 1000;
  return plot(PX, P2.y, PW, P2.h, 'Tool tip, f = 20 kHz, a = 25 µm (typical)', { xMax: 3 * per, yMin: -a * 1.3, yMax: a * 1.3, xl: 't (µs)', yl: 'x (µm), down +', x1: '150' }, (X, Y) => [
    line(ts.map((t) => P(X(t), Y(a * Math.cos((TAU * t) / per)))), 'velocity', 1.5),
    line([P(X(0), Y(a)), P(X(3 * per), Y(a))], 'muted', 0.6, { dash: '3 3' }),
    txt(X(3 * per), Y(a) - 4, 'strikes the grains', 'end', 'note'),
    txt(X(per / 2), Y(-a) + 14, 'T = 1/f = 50 µs', 'start', 'note'),
    dot(P(X(tNow), Y(a * Math.cos((TAU * tNow) / per)))),
  ]);
}

// ───────────────────────────── laser beam ─────────────────────────────

const XP = TRAV.x0 + TRAV.span * 0.55;

function lbmMain(progress: number): Shape[] {
  const f = traverseFrame(progress);
  const top = 236;
  const bot = 268;
  const x0 = TRAV.x0;
  const lag = 6;
  const hx = f.x;
  const out: Shape[] = [box(40, bot, 410, 10, 'die2', E(0.8))];
  const front = (s: number) => hx - lag * Math.pow(s, 1.5);
  const ss = Array.from({ length: 11 }, (_, i) => i / 10);
  out.push(box(50, top, x0 - 52, bot - top, 'work', E()));
  if (f.phase === 'pierce') out.push(box(x0 - 2, top, 440 - x0, bot - top, 'work', E()), poly([P(x0 - 3, top), P(x0 + 3, top), P(x0, top + (bot - top) * f.pierce)], 'melt'));
  else {
    const fr = ss.map((s) => P(front(s), lerp(top, bot, s)));
    out.push(poly([P(x0 - 2, top), ...fr, P(x0 - 2, bot)], 'work', { op: 0.42 }));
    for (let xs = x0 + 9; xs < hx - 4; xs += 9) out.push(line(ss.map((s) => P(xs - lag * Math.pow(s, 1.5), lerp(top, bot, s))), 'shade', 0.5, { op: 0.5 }));
    out.push(line([P(x0 - 2, top), P(hx, top)], 'heat', 1.6, { op: 0.6 }), line([P(x0 - 2, bot), P(front(1), bot)], 'edge', 0.7));
    out.push(poly([...fr, P(440, bot), P(440, top)], 'work', E()), ...(f.phase === 'cut' ? [line(fr, 'melt', 3)] : []));
    if (f.phase === 'cut') out.push(...swarf(P(front(1), bot + 1), Math.PI / 2 + 0.45, progress * 36, { n: 12, speed: 60, spread: 0.5, g: 20 }));
  }
  // beam, lens, nozzle
  const lensY = 96;
  const on = f.phase !== 'stop'; // beam and gas are shut off at the end of the cut
  if (on) out.push(box(hx - 12, 0, 24, lensY, LASER, { op: 0.35 }), line([P(hx - 12, 0), P(hx - 12, lensY)], LASER, 0.8), line([P(hx + 12, 0), P(hx + 12, lensY)], LASER, 0.8));
  if (on) out.push(poly([P(hx - 12, lensY), P(hx + 12, lensY), P(hx, top)], LASER, { op: 0.35 }), line([P(hx - 12, lensY), P(hx, top)], LASER, 0.8), line([P(hx + 12, lensY), P(hx, top)], LASER, 0.8));
  out.push(poly([...arcPts(hx, lensY + 30, 34, -Math.PI * 0.66, -Math.PI * 0.34, 10), ...arcPts(hx, lensY - 30, 34, Math.PI * 0.34, Math.PI * 0.66, 10)], GLASS, E(0.9)));
  out.push(box(hx - 40, lensY - 4, 22, 8, 'frame', E(0.8)), box(hx + 18, lensY - 4, 22, 8, 'frame', E(0.8)));
  const nz = (s: 1 | -1) => [P(hx + s * 34, 120), P(hx + s * 16, 120), P(hx + s * 4, 222), P(hx + s * 9, 222)];
  out.push(...sect(nz(-1), 'copper', P(hx, 222)), ...sect(nz(1), 'copper', P(hx, 222)));
  out.push(box(hx - 34, 112, 68, 8, 'frame', E(0.8)));
  const sd = hx < 250 ? 1 : -1; // labels on the side with room, the gas on the other
  if (on) out.push(vec(P(hx - sd * 74, 132), P(hx - sd * 36, 132), 'gas'), ...flow([P(hx, 124), P(hx, 222)], progress * 900, { gap: 16, len: 6, w: 1, stroke: 'gas', op: 0.8 }), glow(P(hx, top), 10));
  // point P for the temperature panel
  out.push(line([P(XP, top - 10), P(XP, top - 2)], 'ink', 1), txt(XP, top - 13, 'P', 'middle', 'title'));
  if (on) out.push(lead(P(hx + sd * 12, 40), P(hx + sd * 70, 30), 'Laser beam', sd > 0 ? 'start' : 'end'));
  out.push(lead(P(hx + sd * 30, lensY), P(hx + sd * 80, 80), 'Focusing lens', sd > 0 ? 'start' : 'end'));
  out.push(lead(P(hx + sd * 20, 170), P(hx + sd * 80, 160), 'Nozzle (Cu)', sd > 0 ? 'start' : 'end'));
  if (on) out.push(txt(hx - sd * 40, 124, 'Assist gas', sd > 0 ? 'end' : 'start', 'note'));
  out.push(txt(436, bot - 8, 'Workpiece', 'end'));
  if (f.phase === 'cut') out.push(lead(P(front(1) - 2, bot + 8), P(Math.max(100, front(1) - 60), 330), 'Melt blown out', 'end'));
  if (f.phase === 'cut') out.push(vec(P(hx + 30, top - 30), P(hx + 60, top - 30), 'velocity'), txt(hx + 64, top - 26, 'v', 'start', 'note'));
  return out;
}

const tPeak = (xi: number, peak: number, wAhead: number, wBehind: number) => (xi < 0 ? peak * Math.exp(-(xi * xi) / (wAhead * wAhead)) : peak / (1 + (xi / wBehind) ** 2));

function lbmKerfPanel(progress: number): Shape[] {
  const f = traverseFrame(progress);
  const x = PX;
  const y = P1.y;
  const w = PW;
  const xc = x + w / 2;
  const top = y + 74;
  const bot = y + 134;
  const cut = f.x >= XP;
  const near = Math.abs(f.x - XP) < 10;
  const out: Shape[] = [];
  const wt = 9;
  const wb = 6;
  if (cut) {
    out.push(box(xc - 40, top, 80, bot - top, 'heat', { op: 0.22 }));
    out.push(poly([P(x - 2, top), P(xc - wt, top), P(xc - wb, bot), P(x - 2, bot)], 'work', E(1)), poly([P(x + w + 2, top), P(xc + wt, top), P(xc + wb, bot), P(x + w + 2, bot)], 'work', E(1)));
    for (const s of [-1, 1]) {
      out.push(poly([P(xc + s * wt, top), P(xc + s * (wt + 18), top), P(xc + s * (wb + 14), bot), P(xc + s * wb, bot)], 'heat', { op: 0.28 }));
      out.push(line([P(xc + s * (wt + 1.5), top), P(xc + s * (wb + 1.5), bot)], 'fresh', 3), line([P(xc + s * wt, top), P(xc + s * wb, bot)], 'edge', 1));
      out.push(circ(P(xc + s * (wb + 3), bot + 3), 3.4, 'shade', E(0.6)));
    }
  } else {
    out.push(box(x - 2, top, w + 4, bot - top, 'work', E(1)));
    const eat = clamp((f.x - XP + 10) / 10, 0, 1); // the front of the kerf arrives
    if (eat > 0) out.push(poly([P(xc - wt, top), P(xc + wt, top), P(xc + lerp(1, wb, eat), top + eat * (bot - top)), P(xc - lerp(1, wb, eat), top + eat * (bot - top))], 'melt'));
  }
  const lit = clamp((10 - Math.abs(f.x - XP)) / 5, 0, 1); // the beam passes through the section
  if (lit > 0) out.push(poly([P(xc - 30, y + 22), P(xc + 30, y + 22), P(xc + 2, top), P(xc - 2, top)], LASER, { op: 0.5 * lit }), poly([P(xc - 2, top), P(xc + 2, top), P(xc + 16, bot + 20), P(xc - 16, bot + 20)], LASER, { op: 0.3 * lit }));
  out.push(lead(P(xc, top), P(x + w - 8, y + 40), 'focus on the top surface', 'end'));
  if (cut) {
    out.push(lead(P(xc - wt - 12, top + 12), P(x + 8, y + 50), 'HAZ', 'start'), lead(P(xc + wt + 1, top + 20), P(x + w - 8, y + 62), 'recast layer', 'end'), lead(P(xc - wb - 3, bot + 4), P(x + 8, y + 156), 'dross', 'start'), txt(xc, bot + 22, 'kerf', 'middle', 'note'));
  } else out.push(txt(x + 8, y + 156, near ? 'the beam arrives at P' : 'beam has not reached P yet', 'start', 'note'));
  return inset(x, y, w, P1.h, 'Section across the kerf at P (enlarged)', out);
}

/** The sheet in the laser view: melting point of steel, °C. */
const T_STEEL = 1500;

function lbmTempPanel(Tm: number, progress: number): Shape[] {
  const f = traverseFrame(progress);
  const xi = (f.x - XP) / TRAV.span;
  const T0 = 20;
  const span = 0.5;
  const edge = (q: number) => T0 + tPeak(q, 1.45 * Tm, 0.05, 0.12);
  const haz = (q: number) => T0 + tPeak(q, 0.72 * Tm, 0.07, 0.16);
  const qs = Array.from({ length: 81 }, (_, i) => lerp(-span, span, i / 80));
  const qn = clamp(xi, -span, span);
  return plot(PX, P2.y, PW, P2.h, 'Temperature as the beam passes P (qualitative)', { xMax: 2 * span, yMax: 1.6 * Tm, xl: 'time', yl: 'T (°C)', y1: fmt(1.6 * Tm, 2) }, (X, Y) => [
    line([P(X(0), Y(Tm)), P(X(2 * span), Y(Tm))], 'muted', 0.8, { dash: '4 3' }),
    txt(X(2 * span), Y(Tm) - 4, `T_m = ${fmt(Tm, 4)} °C`, 'end', 'note'),
    line(qs.map((q) => P(X(q + span), Y(edge(q)))), 'force', 1.5),
    line(qs.map((q) => P(X(q + span), Y(haz(q)))), 'heat', 1.4),
    txt(X(span) + 10, Y(1.45 * Tm) + 4, 'kerf edge: melts', 'start', 'note'),
    txt(X(span) - 26, Y(0.5 * Tm), 'HAZ: solid', 'end', 'note'),
    dot(P(X(qn + span), Y(edge(qn)))),
    dot(P(X(qn + span), Y(haz(qn))), 'heat'),
  ]);
}

// ───────────────────────────── electron beam ─────────────────────────────

const holeX = (i: number) => 180 + 40 * i;

function ebmMain(progress: number): Shape[] {
  const f = ebmFrame(progress);
  const cx = 240;
  const top = 290;
  const thick = 26;
  const out: Shape[] = [];
  // chamber
  out.push(box(40, 206, cx - 44 - 40, 10, 'die', E()), box(cx + 44, 206, 440 - cx - 44, 10, 'die', E()), box(40, 216, 10, 148, 'die', E()), box(430, 216, 10, 82, 'die', E()), box(430, 322, 10, 42, 'die', E()), box(40, 354, 400, 10, 'die', E()));
  out.push(box(440, 298, 34, 24, 'steel', { cyl: 'x', ...E() }), ...(f.phase === 'vent' ? [] : [vec(P(446, 290), P(478, 290), 'velocity')]));
  out.push(box(50, 216, 380, 138, 'bg', { op: f.phase === 'evacuate' ? 0.25 * (1 - f.evac) : f.phase === 'vent' ? 0.25 : 0 }));
  // column: cathode, grid cup, anode, lens, deflection coils
  out.push(box(cx - 56, 78, 12, 128, 'die', E()), box(cx + 44, 78, 12, 128, 'die', E()));
  out.push(box(cx - 36, 10, 14, 38, 'die2', E()), box(cx + 22, 10, 14, 38, 'die2', E()), box(cx - 36, 44, 28, 6, 'die2', E()), box(cx + 8, 44, 28, 6, 'die2', E()));
  out.push(line([P(cx - 9, 18), P(cx, 32), P(cx + 9, 18)], 'heat', 2.2), glow(P(cx, 32), 8, 0.8));
  out.push(box(cx - 62, 64, 54, 8, 'die', E()), box(cx + 8, 64, 54, 8, 'die', E()));
  for (const s of [-1, 1]) {
    const c = rect(s < 0 ? cx - 86 : cx + 58, 104, 28, 40);
    out.push(...sect(c, 'copper', P(cx, 104)));
    const d = rect(s < 0 ? cx - 80 : cx + 60, 164, 20, 22);
    out.push(...sect(d, 'copper', P(cx, 164), -45));
  }
  // work on the table with the backing sheet
  out.push(box(110, top + thick + 12, 260, 26, 'die2', E()), box(130, top + thick, 220, 12, 'wax', E(0.8)));
  const solid: Pt[] = [P(130, top)];
  for (let i = 0; i < EBM.holes; i++) {
    const hx = holeX(i);
    const dpx = i < f.hole ? 1 : i === f.hole && f.phase !== 'evacuate' ? f.depth : 0;
    if (dpx > 0) solid.push(P(hx - 2.5, top), P(hx - 1.5, top + thick * dpx), P(hx + 1.5, top + thick * dpx), P(hx + 2.5, top));
  }
  solid.push(P(350, top), P(350, top + thick), P(130, top + thick));
  out.push(poly(solid, 'work', E(1)));
  for (let i = 0; i < EBM.holes; i++) if (i < f.hole || (i === f.hole && f.depth >= 1)) out.push(poly(arcPts(holeX(i), top + thick, 4, 0, Math.PI, 8), 'bg', E(0.5)));
  // beam: focus by the lens, deflection to the hole
  if (f.on) {
    const tx = holeX(f.hole);
    const tgt = P(tx, top + thick * f.depth);
    out.push(poly([P(cx - 2, 50), P(cx + 2, 50), P(cx + 6, 124), P(cx - 6, 124)], EBEAM, { op: 0.5 }), poly([P(cx - 6, 124), P(cx + 6, 124), P(cx + 1.5, 176), P(cx - 1.5, 176)], EBEAM, { op: 0.6 }));
    out.push(line([P(cx, 176), P(tx, top)], EBEAM, 2.2, { op: 0.85 }), line([P(tx, top), tgt], EBEAM, 2.2), glow(tgt, 9));
    out.push(...swarf(P(tx, top - 1), -Math.PI / 2, progress * 60, { n: 8, speed: 30, spread: 1, g: 30 }));
  }
  // vacuum gauge
  const ang = lerp(-2.6, -0.6, f.phase === 'evacuate' ? f.evac : f.phase === 'vent' ? 0.3 : 1);
  out.push(circ(P(396, 250), 15, 'frame', E(0.9)), line([P(396, 250), P(396 + 12 * Math.cos(ang), 250 + 12 * Math.sin(ang))], 'force', 1.4), txt(396, 276, 'vacuum', 'middle', 'note'));
  // annotation
  out.push(...supply(14, 12, 140, 38, 'High voltage supply', 'cathode at −HV, anode at 0'), wire([P(154, 30), P(cx - 36, 30)]));
  out.push(lead(P(cx + 9, 20), P(300, 22), 'Cathode (W filament)', 'start'));
  out.push(lead(P(cx + 40, 68), P(300, 60), 'Anode', 'start'));
  out.push(lead(P(cx + 86, 124), P(330, 124), 'Magnetic lens', 'start'));
  out.push(lead(P(cx + 80, 175), P(330, 175), 'Deflection coils', 'start'));
  out.push(txt(60, 232, 'Vacuum chamber', 'start', 'note'), txt(472, 316, 'pump', 'end', 'note'));
  out.push(lead(P(140, top + thick + 6), P(70, 330), 'Backing', 'end'));
  out.push(txt(345, top - 6, 'Workpiece', 'end'));
  return out;
}

function ebmHolePanel(progress: number): Shape[] {
  const f = ebmFrame(progress);
  const x = PX;
  const y = P1.y;
  const w = PW;
  const xc = x + w / 2;
  const top = y + 34;
  const thick = 96;
  const D = f.phase === 'evacuate' ? 0 : f.depth * thick;
  const out: Shape[] = [box(x - 2, top + thick, w + 4, 22, 'wax', E(0.8))];
  out.push(box(xc - 26, top, 52, Math.max(4, D + 8), 'heat', { op: D > 0 ? 0.22 : 0 }));
  const wt = 8;
  const wb = 5;
  const half = (yy: number) => lerp(wt, wb, (yy - top) / thick);
  out.push(poly([P(x - 2, top), P(xc - wt, top), P(xc - half(top + D), top + D), P(xc + half(top + D), top + D), P(xc + wt, top), P(x + w + 2, top), P(x + w + 2, top + thick), P(x - 2, top + thick)], 'work', E(1)));
  if (D > 2) for (const s of [-1, 1]) out.push(line([P(xc + s * (wt + 1.5), top), P(xc + s * (half(top + D) + 1.5), top + D)], 'fresh', 3), line([P(xc + s * wt, top), P(xc + s * half(top + D), top + D)], 'edge', 1));
  if (f.on) {
    out.push(poly([P(xc - 3, y + 18), P(xc + 3, y + 18), P(xc + 1.5, top + D), P(xc - 1.5, top + D)], EBEAM, { op: 0.7 }), glow(P(xc, top + D), 10));
    out.push(...swarf(P(xc, top - 2), -Math.PI / 2, progress * 60, { n: 10, speed: 40, spread: 0.9, g: 30 }));
    if (f.depth >= 0.99) out.push(...swarf(P(xc, top + thick), -Math.PI / 2, progress * 40, { n: 8, speed: 60, spread: 0.2, g: 0, stroke: 'heat' }));
  }
  // the layers beside the hole exist as soon as there is a hole
  if (D > 2) out.push(lead(P(xc + half(top + D * 0.4) + 2, top + D * 0.4), P(x + w - 8, y + 26), 'recast layer', 'end'), lead(P(xc - 20, top + Math.min(8, D * 0.5)), P(x + 8, y + 26), 'HAZ', 'start'));
  out.push(lead(P(xc - 40, top + thick + 10), P(x + 8, y + P1.h - 3), 'backing vaporises at breakthrough', 'start'));
  return inset(x, y, w, P1.h, `Hole ${f.hole + 1}, drilled by pulses (enlarged)`, out);
}

function ebmPulsePanel(progress: number): Shape[] {
  const f = ebmFrame(progress);
  const n = f.phase === 'evacuate' ? 0 : f.depth * EBM.pulses;
  const stair: Pt[] = [];
  return plot(PX, P2.y, PW, P2.h, 'Hole depth per pulse (qualitative)', { xMax: EBM.pulses, yMax: 1.15, xl: 'pulse n', yl: 'depth / thickness', x1: `${EBM.pulses}`, y1: '1.15' }, (X, Y) => {
    for (let i = 0; i < EBM.pulses; i++) stair.push(P(X(i), Y(i / EBM.pulses)), P(X(i + 1), Y(i / EBM.pulses)), P(X(i + 1), Y((i + 1) / EBM.pulses)));
    return [line([P(X(0), Y(1)), P(X(EBM.pulses), Y(1))], 'muted', 0.7, { dash: '4 3' }), txt(X(0.3), Y(1) - 4, 'through the plate', 'start', 'note'), line(stair, 'velocity', 1.5), dot(P(X(n), Y(Math.floor(n + 1e-9) / EBM.pulses)))];
  });
}

// ───────────────────────────── abrasive jet ─────────────────────────────

/** Stand-off (relative) along the traverse, removal rate peaks at an intermediate stand-off. */
export const sod = (u: number) => 0.15 + 0.85 * u;
const rate = (s: number) => (s / 0.5) * Math.exp(1 - s / 0.5);
export const ajmWidth = (s: number) => 10 + 36 * s;
export const ajmDepth = (s: number) => (14 * rate(s) * 14) / ajmWidth(s);

function ajmMain(progress: number): Shape[] {
  const f = traverseFrame(progress);
  const top = 270;
  const bot = 322;
  const x0 = TRAV.x0;
  const s = sod(f.u);
  const exitY = top - lerp(10, 50, f.u);
  const hx = f.x;
  const out: Shape[] = [box(40, bot, 410, 12, 'die2', E(0.8))];
  const xs = Array.from({ length: 121 }, (_, i) => lerp(50, 440, i / 120));
  const z = (xx: number) => {
    if (f.phase === 'pierce' || xx < x0 - 4) return 0;
    const uu = clamp((xx - x0) / TRAV.span, 0, 1);
    const ahead = xx - hx;
    const k = ahead <= -ajmWidth(s) / 2 ? 1 : ahead >= ajmWidth(s) / 2 ? 0 : 0.5 - ahead / ajmWidth(s);
    return ajmDepth(sod(uu)) * clamp(k, 0, 1);
  };
  out.push(poly([P(50, bot), ...xs.map((xx) => P(xx, top + z(xx))), P(440, bot)], 'work', E(1.1)));
  // supply: gas, mixing chamber with powder and vibrator, hose to the nozzle
  out.push(box(40, 40, 62, 50, 'frame', E()), box(46, 52, 50, 34, 'powder'), txt(71, 32, 'mixing chamber', 'middle', 'note'));
  out.push(line([P(48, 96), P(56, 104), P(64, 96), P(72, 104), P(80, 96), P(88, 104), P(96, 96)], 'edge', 1), txt(71, 120, 'vibrator', 'middle', 'note'));
  const on = f.phase !== 'stop'; // the air is shut off at the end of the groove
  if (on) out.push(vec(P(4, 66), P(38, 66), 'gas'), txt(6, 58, 'dry air', 'start', 'note'));
  out.push(line([P(102, 64), P(hx, 64), P(hx, exitY - 58)], 'rubber', 6, { join: 'round' }), ...(on ? flow([P(102, 64), P(hx, 64), P(hx, exitY - 58)], progress * 900, { gap: 16, len: 6, w: 1, stroke: 'gas' }) : []));
  const nz = (sg: 1 | -1) => [P(hx + sg * 12, exitY - 58), P(hx + sg * 3, exitY - 58), P(hx + sg * 3, exitY), P(hx + sg * 7, exitY)];
  out.push(...sect(nz(-1), 'die', P(hx, exitY)), ...sect(nz(1), 'die', P(hx, exitY)));
  // diverging jet
  const wj = ajmWidth(s) / 2;
  if (on) out.push(poly([P(hx - 3, exitY), P(hx + 3, exitY), P(hx + wj, top + z(hx)), P(hx - wj, top + z(hx))], 'gas', { op: 0.25 }));
  if (on) for (const sg of [-1, 0.5, 0, -0.5, 1]) out.push(...carried([P(hx + sg * 2, exitY), P(hx + sg * wj * 0.9, top + z(hx) - 1)], progress * 1200, 4, 1.3, 'rgb(120 120 130)', 3 + sg * 4));
  // dust hood
  // it travels with the nozzle, next to the jet
  out.push(poly([P(hx + 58, 112), P(hx + 76, 112), P(hx + 76, 160), P(hx + 104, 196), P(hx + 104, 204), P(hx + 32, 204), P(hx + 32, 196), P(hx + 58, 160)], 'frame', E()), vec(P(hx + 67, 156), P(hx + 67, 122), 'velocity'), txt(hx + 67, 104, 'to dust collector', 'middle', 'note'));
  out.push(lead(P(hx - 6, exitY - 30), P(Math.max(hx - 60, 80), exitY - 50), 'Nozzle (WC)', 'end'));
  if (top - exitY > 20) out.push(dim(P(hx + 26, exitY), P(hx + 26, top), -0.01, ''), txt(hx + 33, (exitY + top) / 2 + 4, 'SOD', 'start'));
  out.push(txt(436, bot - 10, 'Workpiece', 'end'));
  return out;
}

function ajmSectionPanel(progress: number): Shape[] {
  const f = traverseFrame(progress);
  const s = sod(f.u);
  const x = PX;
  const y = P1.y;
  const w = PW;
  const xc = x + w / 2;
  const top = y + 110;
  const exitY = top - lerp(20, 76, f.u);
  const wj = ajmWidth(s) * 1.2;
  const D = f.phase === 'pierce' ? 0 : ajmDepth(s) * 1.3;
  const xs = Array.from({ length: 61 }, (_, i) => lerp(x - 2, x + w + 2, i / 60));
  const prof = xs.map((xx) => P(xx, top + D * Math.exp(-(((xx - xc) / (wj * 0.55)) ** 2))));
  const out: Shape[] = [poly([...prof, P(x + w + 2, y + P1.h + 2), P(x - 2, y + P1.h + 2)], 'work', E(1))];
  if (f.phase !== 'stop') out.push(poly([P(xc - 4, exitY), P(xc + 4, exitY), P(xc + wj, top), P(xc - wj, top)], 'gas', { op: 0.25 }));
  out.push(...sect([P(xc - 18, y + 20), P(xc - 4, y + 20), P(xc - 4, exitY), P(xc - 9, exitY)], 'die', P(xc, exitY)), ...sect([P(xc + 4, y + 20), P(xc + 18, y + 20), P(xc + 9, exitY), P(xc + 4, exitY)], 'die', P(xc, exitY)));
  out.push(dim(P(xc + 40, exitY), P(xc + 40, top), -6, 'SOD'), dim(P(xc - wj, top + 30), P(xc + wj, top + 30), 0.1, 'groove width'));
  out.push(txt(x + 8, y + P1.h - 8, 'larger stand-off: wider, shallower groove', 'start', 'note'));
  return inset(x, y, w, P1.h, 'Section across the groove at the nozzle', out);
}

function ajmRatePanel(progress: number): Shape[] {
  const f = traverseFrame(progress);
  const ss = Array.from({ length: 41 }, (_, i) => 0.1 + (0.95 * i) / 40);
  const s = sod(f.u);
  return plot(PX, P2.y, PW, P2.h, 'Removal rate vs stand-off (qualitative)', { xMax: 1.1, yMax: 1.2, xl: 'stand-off distance', yl: 'MRR' }, (X, Y) => [
    line(ss.map((q) => P(X(q), Y(rate(q)))), 'velocity', 1.5),
    txt(X(0.5), Y(1) - 6, 'optimum', 'middle', 'note'),
    dot(P(X(s), Y(rate(s)))),
  ]);
}

// ───────────────────────────── all variants ─────────────────────────────

const RUN_STAGES = (name: string): [string, number][] => [['Approach', RUN.a], [name, RUN.r], ['Retract', 1]];
const TRAV_STAGES = (name: string): [string, number][] => [['Pierce', TRAV.pierce], [name, TRAV.stop], ['Stop', 1]];

export function nontradDrawing(g: NtValues, progress: number): NtDrawing {
  const p = clamp(progress, 0, 1);
  if (g.mode === 'edm' || g.mode === 'ecm') {
    const ecm = g.mode === 'ecm';
    const { shapes, f } = sinkMain(g, p, ecm);
    const enl = ecm ? 7 / (0.3 * f.k) : 4 / (0.025 * f.k);
    return {
      H,
      shapes: [main(shapes), ...(ecm ? ecmGapPanel(p) : sparkPanel(g, p)), ...volumePanel(g, f.time, f.removed)],
      view: ecm ? 'Section through tool and work, electrochemical machining' : 'Section through electrode and work, die-sinking EDM',
      scale: `Cavity to scale, gap enlarged ≈ ×${fmt(enl, 2)}`,
      phase: f.phase === 'machining' ? (ecm ? 'anodic dissolution, tool fed at constant rate' : 'sparking, servo holds the gap') : f.phase === 'approach' ? 'approach' : 'retract',
      stages: RUN_STAGES(ecm ? 'Dissolve at constant feed' : 'Spark erosion, servo feed'),
      hud: [
        ['Current I', `${fmt(g.I, 3)} A`],
        [ecm ? 'MRR = C I' : 'MRR = 4·10⁴ I T_m^−1.23', `${fmt(g.MRR, 3)} mm³/min`],
        ['Removed', `${fmt(f.removed, 3)} of ${fmt(g.V, 3)} mm³`],
        ['Time', `${fmt(f.time, 3)} of ${fmt(g.t, 3)} min`],
      ],
    };
  }
  if (g.mode === 'wire_edm') {
    const f = wireFrame(p);
    return {
      H,
      shapes: [main(wireMain(g, p)), ...kerfPanel(g, p), ...volumePanel(g, g.t * f.u, g.V * f.u)],
      view: 'Section along the cut, travelling-wire EDM',
      scale: 'Schematic, wire and kerf enlarged',
      phase: f.phase === 'approach' ? 'wire threaded through the start hole' : f.phase === 'machining' ? 'contour cutting' : 'cut finished',
      stages: [['Thread wire', RUN.a], ['Cut the contour', RUN.r], ['Done', 1]],
      hud: [
        ['Kerf b = d_w + 2s', `${fmt(g.b, 3)} mm`],
        ['MRR = V_f h b', `${fmt(g.MRR, 3)} mm³/min`],
        ['Contour cut', `${fmt(g.L * f.u, 3)} of ${fmt(g.L, 3)} mm`],
        ['Time', `${fmt(g.t * f.u, 3)} of ${fmt(g.t, 3)} min`],
      ],
    };
  }
  if (g.mode === 'ecg') {
    const f = ecgFrame(p);
    return {
      H,
      shapes: [main(ecgMain(p)), ...ecgGapPanel(p), ...volumePanel(g, g.t * f.u, g.V * f.u)],
      view: 'End view of the wheel, electrochemical grinding',
      scale: 'Schematic, gap enlarged',
      phase: f.phase === 'machining' ? 'electrolytic grinding' : f.phase,
      stages: RUN_STAGES('Grind'),
      hud: [
        ['Current I', `${fmt(g.I, 3)} A`],
        ['MRR = C I', `${fmt(g.MRR, 3)} mm³/min`],
        ['Removed', `${fmt(g.V * f.u, 3)} of ${fmt(g.V, 3)} mm³`],
        ['Time', `${fmt(g.t * f.u, 3)} of ${fmt(g.t, 3)} min`],
      ],
    };
  }
  if (g.mode === 'cm') {
    const { shapes, f } = cmMain(g, p);
    const panel = plot(PX, P2.y, PW, P2.h, 'Depth and undercut against time', { xMax: g.t, yMax: Math.max(g.d, g.u) * 1.1, xl: 't (min)', yl: 'mm', x1: fmt(g.t, 3) }, (X, Y) => [
      line([P(X(0), Y(0)), P(X(g.t), Y(g.d))], 'velocity', 1.6),
      line([P(X(0), Y(0)), P(X(g.t), Y(g.u))], 'force', 1.4, { dash: '5 3' }),
      // the label of the upper line stands above its end, the other one below the whole line
      txt(X(g.t) - 4, Y(g.d) + (g.d >= g.u ? -6 : 13 + ((Y(0) - Y(g.d)) / (X(g.t) - X(0))) * 118), `d, r_e = ${fmt(g.re, 3)} mm/min`, 'end', 'note'),
      txt(X(g.t) - 4, Y(g.u) + (g.u > g.d ? -6 : 13 + ((Y(0) - Y(g.u)) / (X(g.t) - X(0))) * 56), 'u = E_f d', 'end', 'note'),
      dot(P(X(f.time), Y(f.depth)), 'velocity'),
      dot(P(X(f.time), Y(f.under))),
    ]);
    return {
      H,
      shapes: [main(shapes), ...undercutPanel(g, f), ...panel],
      view: 'Section through the pocket, chemical machining',
      scale: 'Plate to scale, maskant thickness enlarged',
      phase: ETCH_STAGES[f.stage][0].toLowerCase(),
      stages: ETCH_STAGES,
      hud: [
        ['Etch depth d', `${fmt(f.depth, 3)} of ${fmt(g.d, 3)} mm`],
        ['Undercut u = E_f d', `${fmt(f.under, 3)} mm`],
        ['Etch time', `${fmt(f.time, 3)} of ${fmt(g.t, 3)} min`],
        ['Etch rate r_e', `${fmt(g.re, 3)} mm/min`],
      ],
    };
  }
  if (g.mode === 'wjm' || g.mode === 'awjm') {
    const f = traverseFrame(p);
    const aw = g.mode === 'awjm';
    return {
      H,
      shapes: [main(jetMain(g, p, aw)), ...(aw ? kerfTaperPanel(p) : orificePanel(g, p)), ...(aw ? particlePanel(p) : cutLengthPanel(g, f.u))],
      view: aw ? 'Section along the cut, abrasive water-jet machining' : 'Section along the cut, water-jet machining',
      scale: 'Schematic, cut length compressed',
      phase: f.phase === 'pierce' ? 'piercing' : f.phase === 'cut' ? 'cutting' : 'jet off',
      stages: TRAV_STAGES('Cut'),
      hud: aw
        ? [
            ['Cutting speed (typical)', 'up to 7.5 m/min'],
            ['Abrasive', 'garnet, entrained in the mixing chamber'],
            ['Heat-affected zone', 'none'],
            ['Head travel', `${fmt(f.u * 100, 3)} %`],
          ]
        : [
            ['Jet velocity v_j', `${fmt(g.vj, 3)} m/s`],
            ['Pressure p', `${fmt(g.p, 3)} MPa`],
            ['Cut', `${fmt(g.L * f.u, 3)} of ${fmt(g.L, 3)} mm`],
            ['Time', `${fmt(g.t * f.u, 3)} of ${fmt(g.t, 3)} min`],
          ],
    };
  }
  if (g.mode === 'usm') {
    const f = usmFrame(p);
    return {
      H,
      shapes: [main(usmMain(p)), ...usmGapPanel(p), ...usmWavePanel(p)],
      view: 'Section through the acoustic head and work, ultrasonic machining',
      scale: 'Schematic, amplitude and grit enlarged, slow motion',
      phase: f.phase === 'machining' ? 'ultrasonic microchipping' : f.phase,
      stages: RUN_STAGES('Machine (vibrating tool)'),
      hud: [
        ['Frequency (typical)', '≈ 20 kHz'],
        ['Amplitude (typical)', '15–50 µm'],
        ['Tool tip x', `${fmt(USM.a * 1000 * Math.cos(f.th), 2)} µm`],
        ['Abrasive', 'B₄C, SiC or Al₂O₃ in water'],
      ],
    };
  }
  if (g.mode === 'lbm') {
    const f = traverseFrame(p);
    return {
      H,
      shapes: [main(lbmMain(p)), ...lbmKerfPanel(p), ...lbmTempPanel(T_STEEL, p)],
      view: 'Section along the cut, laser-beam machining',
      scale: 'Schematic, kerf enlarged',
      phase: f.phase === 'pierce' ? 'piercing' : f.phase === 'cut' ? 'laser cutting the kerf' : 'beam off',
      stages: TRAV_STAGES('Cut'),
      hud: [
        ['Cutting speed (typical)', '0.5–7.5 m/min'],
        ['Atmosphere', 'air, assist gas O₂ or N₂, no vacuum'],
        ['Work', `steel, T_m = ${T_STEEL} °C`],
        ['Head travel', `${fmt(f.u * 100, 3)} %`],
      ],
    };
  }
  if (g.mode === 'ebm') {
    const f = ebmFrame(p);
    return {
      H,
      shapes: [main(ebmMain(p)), ...ebmHolePanel(p), ...ebmPulsePanel(p)],
      view: 'Section through the electron gun and vacuum chamber',
      scale: 'Schematic',
      phase: f.phase === 'evacuate' ? 'pumping the chamber down' : f.phase === 'drill' ? `drilling hole ${f.hole + 1} of ${EBM.holes}` : 'venting the chamber',
      stages: [['Evacuate', EBM.evac], ['Drill by pulses', EBM.vent], ['Vent', 1]],
      hud: [
        ['Chamber', f.phase === 'evacuate' ? 'pumping down' : f.phase === 'drill' ? 'high vacuum' : 'venting'],
        ['Hole', `${f.hole + 1} of ${EBM.holes}`],
        ['Pulses on this hole', `${Math.min(EBM.pulses, Math.ceil(f.depth * EBM.pulses))} of ${EBM.pulses}`],
        ['MRR (typical)', '1–2 mm³/min'],
      ],
    };
  }
  const f = traverseFrame(p);
  return {
    H,
    shapes: [main(ajmMain(p)), ...ajmSectionPanel(p), ...ajmRatePanel(p)],
    view: 'Section along the groove, abrasive-jet machining',
    scale: 'Schematic, groove depth enlarged',
    phase: f.phase === 'pierce' ? 'jet on' : f.phase === 'cut' ? 'eroding the groove, stand-off rising' : 'jet off',
    stages: TRAV_STAGES('Erode, stand-off rising'),
    hud: [
      ['Abrasive', 'Al₂O₃ or SiC powder in dry air or CO₂'],
      ['Stand-off (relative)', fmt(sod(f.u), 2)],
      ['Removal rate (relative)', fmt(rate(sod(f.u)), 2)],
      ['Use', 'slots, deburring, etching brittle parts'],
    ],
  };
}
