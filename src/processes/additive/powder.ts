/**
 * Powder beds: laser sintering of polymers (SLS), laser and electron-beam melting of metals (LPBF, EBM) and binder jetting.
 * The chamber, the powder balance and the motion are the same (bedFrame in scene.ts, tested); the head above the bed, the
 * spreading tool and the side panels differ.
 */
import { arcPts, type Pt } from '../../core/geometry2d';
import { fmt } from '../../core/format';
import { clamp, lerp } from '../../core/numeric';
import type { Fill, Shape } from '../../core/shapes';
import { P, box, circ, clipTo, dim, flow, group, hash, inset, lead, line, mod, poly, swarf, txt, vec } from '../../core/tech';
import { plotPanel, niceTicks } from '../plastics/panel';
import { EBEAM, E, GLASS, H, LASER, P1, P2, glow, main, mm, ramp, sect, smooth, type AmDrawing } from './kit';
import type { BinderValues } from './model';
import { BED, bedFrame, bedProbe, hatchCount, type AmValues, type BedFrame } from './scene';

type Kind = 'sls' | 'lpbf' | 'ebm' | 'binder';
export const PL = 205;
export const PR = 295;
const POLY: Fill = 'rgb(238 232 214)';
/** Powder that holds binder. */
const BOUND: Fill = 'rgb(196 140 62)';
export const ROLL = 11;

/** Part (or bound powder) in section. */
function solid(kind: Kind, x: number, y: number, w: number, h: number, stroke = 1.1): Shape[] {
  if (w <= 0 || h <= 0) return [];
  if (kind === 'binder') return [box(x, y, w, h, 'powder'), box(x, y, w, h, BOUND, { op: 0.42 }), box(x, y, w, h, 'none', E(stroke))];
  return [box(x, y, w, h, kind === 'sls' ? POLY : 'work', E(stroke))];
}

// ───────────────────────────── chamber ─────────────────────────────

function chamber(kind: Kind, f: BedFrame): Shape[] {
  const { L, y: yb, doseX: [d0, d1], buildX: [b0, b1], overX: [o0, o1] } = BED;
  const out: Shape[] = [];
  const hopper = kind === 'ebm';
  const walls = (hopper ? [[16, b0], [b1, o0], [o1, 468]] : [[16, d0], [d1, b0], [b1, o0], [o1, 468]]) as [number, number][];
  for (const [a, b] of walls) out.push(box(a, yb, b - a, 132, 'die', E()));
  if (kind !== 'binder') out.push(box(8, 100, 8, 268, 'die', E()), box(468, 100, 8, 268, 'die', E()));
  // powder supply: a well with a piston, or a hopper that drops the dose in front of the rake
  const dropNow = f.phase === 'recoat' ? f.lowered - f.layer : 1;
  if (hopper) {
    const used = f.dosed * L * 0.55;
    const y0 = 132 + used;
    out.push(poly([P(24, y0), P(92, y0), P(92, 176), P(64, 200), P(52, 200), P(24, 176)], 'powder', E(0.6)));
    out.push(line([P(24, 116), P(24, 176), P(52, 200), P(52, 207)], 'edge', 2.4), line([P(92, 116), P(92, 176), P(64, 200), P(64, 207)], 'edge', 2.4));
    const falling = f.phase === 'recoat' && f.u < 0.2;
    if (falling) out.push(box(54, 200, 8, yb - 200, 'powder', { op: Math.min(1, 8 * f.u, 8 * (0.2 - f.u) + 0.2) }));
    else out.push(line([P(52, 207), P(64, 207)], 'edge', 1.6));
  } else {
    const yDose = 346 - f.dosed * L;
    out.push(box(d0, yb, d1 - d0, yDose - yb, 'powder', E(0.6)), box(d0, yDose, d1 - d0, 10, 'die2', E()), box((d0 + d1) / 2 - 8, yDose + 10, 16, 368 - yDose, 'steel', { cyl: 'y', ...E(0.8) }));
  }
  // build well: platform, powder and part
  const yPlat = yb + 112 + f.lowered * L;
  const fresh = clamp(f.laidTo, b0, b1);
  out.push(poly([P(b0, yPlat), P(b0, yb), P(fresh, yb), P(fresh, yb + dropNow * L), P(b1, yb + dropNow * L), P(b1, yPlat)].filter((_q, i) => !(i === 1 && fresh === b0)), 'powder', E(0.6)));
  const partTop = yb + dropNow * L;
  out.push(...solid(kind, PL, partTop, PR - PL, yPlat - 8 - partTop));
  for (let yy = partTop + L; yy < yPlat - 8; yy += L) out.push(line([P(PL, yy), P(PR, yy)], 'shade', 0.5, { op: 0.5 }));
  // metal parts stand on short supports, sintered and printed ones lie free in the powder
  if (kind === 'lpbf' || kind === 'ebm') for (let xx = PL + 4; xx < PR; xx += 9.1) out.push(line([P(xx, yPlat - 8), P(xx, yPlat)], 'work', 2.2));
  out.push(box(b0, yPlat, b1 - b0, 10, 'die2', E()), box((b0 + b1) / 2 - 9, yPlat + 10, 18, 368 - yPlat, 'steel', { cyl: 'y', ...E(0.8) }));
  // overflow: what the blade carries past the bed
  const over = f.layer + (f.phase === 'recoat' ? ramp(f.blade, o0, o1) * (f.lifted ? 0 : 1) + (f.lifted ? 1 : 0) : 1);
  out.push(box(o0, 334 - 6 * over, o1 - o0, 34 + 6 * over, 'powder', E(0.6)));
  if (kind === 'ebm') out.push(...sinteredCake(f));
  if (f.phase !== 'recoat' || f.layer > 0) out.push(...fused(kind, f));
  return out;
}

/** Electron-beam melting: the bed is hot, preheating the new layer makes it glow and cake. */
function sinteredCake(f: BedFrame): Shape[] {
  const [b0, b1] = BED.buildX;
  const hot = f.phase === 'heat' ? 0.1 + 0.3 * Math.sin(Math.PI * Math.min(1, f.u * 1.1)) ** 2 : f.phase === 'scan' ? 0.1 : 0.1 * (1 - f.u);
  return [box(b0, BED.y, b1 - b0, 60, { g: 'lin', a: P(0, BED.y), b: P(0, BED.y + 60), stops: [[0, '#e8742a', Math.max(0, hot)], [1, '#e8742a', 0]] })];
}

/** The part of the present layer that is already solid in the section y = a/2. */
function fused(kind: Kind, f: BedFrame): Shape[] {
  if (f.phase !== 'scan' && f.phase !== 'dry') return [];
  const W = PR - PL;
  if (kind === 'binder') {
    const x1 = PL + W * (f.phase === 'dry' ? 1 : clamp((printX(f) - PL) / W, 0, 1));
    return solid(kind, PL, BED.y, x1 - PL, BED.L, 0.7);
  }
  const t = W / f.nd;
  const out: Shape[] = [];
  if (f.contour >= 0.375) out.push(...solid(kind, PR - t / 2, BED.y, t / 2, BED.L, 0.5));
  if (f.contour >= 0.875) out.push(...solid(kind, PL, BED.y, t / 2, BED.L, 0.5));
  const done = Math.floor(f.hatches + 0.5);
  if (done > 0) out.push(...solid(kind, PL, BED.y, Math.min(W, done * t + (f.offset > 0 ? t / 2 : 0)), BED.L, 0.6));
  return out;
}

/** Blade, rake or counter-rotating roller with the powder in front of it. */
function spreader(kind: Kind, f: BedFrame): Shape[] {
  const yb = BED.y;
  const lift = f.lifted ? 5 * Math.min(1, (f.u - 0.8) / 0.03, (1 - f.u) / 0.03) : 0;
  const x = f.blade;
  const out: Shape[] = [];
  const rolling = kind === 'sls' || kind === 'binder';
  if (f.phase === 'recoat') {
    const [d0, d1] = BED.doseX;
    const rise = BED.dose * BED.L * Math.min(1, f.u / 0.2);
    const front = x + (rolling ? 3 : BED.blade);
    if (kind === 'ebm' && f.u < 0.2 && f.heap > 1) {
      // the dose runs out of the hopper into a heap
      const b = Math.sqrt(f.heap / 0.6);
      out.push(poly([P(58 - b, yb), P(58, yb - 0.6 * b), P(58 + b, yb)], 'powder', E(0.6)));
    } else if (kind !== 'ebm' && !f.lifted && front < d1) {
      // the raised column is cut off by the blade: what is left of it ahead, the heap on top of it
      const left = Math.max(d0, front);
      out.push(box(left, yb - rise, d1 - left, rise, 'powder', E(0.6)));
      const cut = Math.max(0, f.heap - rise * (d1 - left));
      const b = Math.sqrt((2 * cut) / 0.8);
      if (cut > 4) out.push(poly([P(front, yb - rise), P(front, yb - rise - 0.8 * b), P(front + b, yb - rise)], 'powder', E(0.6)));
    } else if (!f.lifted && f.heap > 1) {
      const b = Math.sqrt((2 * f.heap) / 0.7);
      const at = kind === 'ebm' ? Math.max(front, 58 - b * 0.5) : front;
      const k = kind === 'ebm' ? ramp(front, 30, 62) : 1;
      // the free heap is pushed together into a wedge in front of the rake
      out.push(poly([P(at, yb), P(at + lerp(b * 0.5, 0, k), yb - 0.7 * b * lerp(0.72, 1, k)), P(at + b, yb)], 'powder', E(0.6)));
    }
  }
  if (rolling) {
    const c = P(x, yb - ROLL - lift);
    // turns against the direction of travel, so that it lifts the powder and lays it down smoothly
    const a = f.lifted || f.phase !== 'recoat' ? 0 : -(x - BED.doseX[0]) / ROLL * 1.4;
    out.push(circ(c, ROLL, 'steel', { stroke: 'edge', w: 1.2, ball: true }), circ(c, 3, 'frame', E(0.8)), line([P(c.x + 4 * Math.cos(a), c.y + 4 * Math.sin(a)), P(c.x + 9 * Math.cos(a), c.y + 9 * Math.sin(a))], 'accent', 1.8, { cap: 'round' }));
  } else out.push(...sect([P(x, yb - 34 - lift), P(x + BED.blade, yb - 34 - lift), P(x + BED.blade, yb - lift), P(x, yb - lift)], 'tool', P(x, yb), 45, 4.6), box(x - 6, yb - 48 - lift, 20, 14, 'frame', E()));
  const top = rolling ? yb - 2 * ROLL : yb - 48;
  if (f.phase === 'recoat' && !f.lifted && f.u >= 0.2) out.push(vec(P(x - 16, top - 12), P(x + 22, top - 12), 'velocity'));
  const name = kind === 'ebm' ? 'Rake' : rolling ? 'Roller, turns backwards' : 'Recoater blade';
  // the label goes over the heap while the powder is spread; under the print head it moves down beside the parked roller
  const low = kind !== 'binder' ? 0 : f.phase !== 'recoat' ? 1 : f.u < 0.2 ? (f.layer === 1 ? 1 - smooth(f.u / 0.12) : 0) : smooth(ramp(f.u, 0.74, 0.82));
  const at = P(lerp(clamp(x + 44, kind === 'ebm' ? 150 : 120, kind === 'binder' ? 320 : 400), clamp(x + 80, 100, 396), low), lerp(kind === 'ebm' ? 186 : 158, 200, low));
  out.push(lead(P(x + (rolling ? 0 : 4), top - 2 - lift), at, name, 'middle'));
  return out;
}

// ───────────────────────────── heads ─────────────────────────────

const spotAt = (g: AmValues, f: BedFrame) => P(PL + (f.spot.x / g.a) * (PR - PL), BED.y);

function laserHead(kind: 'sls' | 'lpbf', g: AmValues, f: BedFrame, progress: number): Shape[] {
  const out: Shape[] = [box(8, 96, 212, 8, 'die', E()), box(280, 96, 196, 8, 'die', E()), box(220, 97, 60, 6, GLASS, E(0.7))];
  const on = f.phase === 'scan';
  if (on) {
    const sp = spotAt(g, f);
    out.push(poly(arcPts(sp.x, BED.y, kind === 'sls' ? 4 : 6, 0, Math.PI, 10), kind === 'sls' ? 'polymelt' : 'melt'), glow(sp, kind === 'sls' ? 8 : 12, kind === 'sls' ? 0.7 : 1));
    if (kind === 'lpbf') out.push(...swarf(sp, -Math.PI / 2 - 0.3, progress * 50, { n: 8, speed: 26, spread: 1.4, g: 20 }));
    out.push(line([P(250, 76), sp], LASER, 1.8));
  }
  const op = on ? 1 : 0.18;
  out.push(box(16, 20, 104, 28, 'frame', E()), txt(68, 38, kind === 'sls' ? 'CO₂ laser' : 'Fibre laser', 'middle'), line([P(120, 34), P(244, 34)], LASER, 1.8, { op }));
  out.push(line([P(238, 28), P(252, 40)], 'edge', 2.4), line([P(246, 46), P(258, 34)], 'edge', 2.4), line([P(250, 40), P(250, 64)], LASER, 1.8, { op }));
  out.push(poly([...arcPts(250, 80, 22, -Math.PI * 0.72, -Math.PI * 0.28, 10), ...arcPts(250, 52, 22, Math.PI * 0.28, Math.PI * 0.72, 10)], GLASS, E(0.9)));
  out.push(lead(P(256, 37), P(300, 30), 'Galvo mirrors', 'start'), lead(P(272, 66), P(310, 66), 'f-θ lens', 'start'));
  if (kind === 'sls') {
    // the bed is kept just below the melting point by infrared heaters
    for (const x of [170, 296]) {
      out.push(box(x, 112, 34, 7, 'copper', E(0.8)));
      for (let i = 0; i < 3; i++) out.push(line(Array.from({ length: 9 }, (_, k) => P(x + 7 + i * 10 + 2 * Math.sin(k * 1.3 + progress * 60), 124 + k * 3)), 'heat', 1, { op: 0.55 }));
    }
    out.push(lead(P(328, 115), P(360, 128), 'Infrared heaters', 'start'), txt(24, 120, 'N₂ atmosphere', 'start', 'note'));
  } else out.push(...flow([P(462, 214), P(20, 214)], progress * 700, { gap: 34, len: 10, w: 1, stroke: 'gas', op: 0.8 }), lead(P(446, 213), P(446, 132), 'Ar flow', 'middle'));
  return out;
}

function electronHead(g: AmValues, f: BedFrame, volt: number): Shape[] {
  const cx = 250;
  const out: Shape[] = [box(8, 96, 206, 8, 'die', E()), box(286, 96, 190, 8, 'die', E())];
  // column: hot cathode, anode, focus and deflection coils
  out.push(box(cx - 36, 4, 8, 92, 'die', E()), box(cx + 28, 4, 8, 92, 'die', E()));
  out.push(line([P(cx - 7, 6), P(cx, 16), P(cx + 7, 6)], 'heat', 2.2), glow(P(cx, 16), 7, 0.8));
  out.push(box(cx - 28, 28, 23, 5, 'die2', E(0.8)), box(cx + 5, 28, 23, 5, 'die2', E(0.8)));
  for (const s of [-1, 1]) out.push(...sect([P(cx + s * 14, 42), P(cx + s * 27, 42), P(cx + s * 27, 58), P(cx + s * 14, 58)], 'copper', P(cx, 42)), ...sect([P(cx + s * 15, 68), P(cx + s * 27, 68), P(cx + s * 27, 84), P(cx + s * 15, 84)], 'copper', P(cx, 68), -45));
  if (f.phase === 'scan') {
    const sp = spotAt(g, f);
    out.push(poly([P(cx - 1, 18), P(cx + 1, 18), P(cx + 5, 50), P(cx + 1.5, 76), P(cx - 1.5, 76), P(cx - 5, 50)], EBEAM, { op: 0.6 }), line([P(cx, 76), sp], EBEAM, 2.2, { op: 0.9 }));
    out.push(poly(arcPts(sp.x, BED.y, 6, 0, Math.PI, 10), 'melt'), glow(sp, 13));
  } else if (f.phase === 'heat') {
    // defocused beam, jumping over the whole bed
    const [b0, b1] = BED.buildX;
    const k = Math.floor(f.u * 26);
    const x = lerp(b0 + 14, b1 - 14, hash(k, 3));
    const op = Math.min(1, f.u * 12, (1 - f.u) * 12);
    out.push(group([poly([P(cx - 1, 18), P(cx + 1, 18), P(cx + 5, 50), P(cx + 3, 76), P(cx - 3, 76), P(cx - 5, 50)], EBEAM, { op: 0.5 }), poly([P(cx - 2, 76), P(cx + 2, 76), P(x + 13, BED.y), P(x - 13, BED.y)], EBEAM, { op: 0.35 })], { op }));
  }
  const ang = -0.6;
  out.push(circ(P(430, 134), 15, 'frame', E(0.9)), line([P(430, 134), P(430 + 11 * Math.cos(ang), 134 + 11 * Math.sin(ang))], 'force', 1.4), txt(430, 162, 'vacuum', 'middle', 'note'));
  out.push(box(120, 6, 72, 24, 'frame', E()), txt(156, 22, `${fmt(volt, 3)} kV`, 'middle'), line([P(192, 18), P(cx - 8, 18), P(cx - 7, 8)], 'ink', 0.9));
  out.push(lead(P(cx + 6, 9), P(306, 14), 'Cathode', 'start'), lead(P(cx + 24, 30), P(306, 34), 'Anode', 'start'), lead(P(cx + 27, 50), P(306, 54), 'Focusing coil', 'start'), lead(P(cx + 27, 77), P(306, 76), 'Deflection coils', 'start'));
  out.push(lead(P(40, 160), P(104, 128), 'Powder hopper', 'start'));
  return out;
}

/** Print head over the bed, x of its nozzle row (px). */
export const printX = (f: BedFrame) => (f.phase === 'scan' ? lerp(BED.buildX[0] - 26, BED.buildX[1] + 26, f.u) : lerp(BED.buildX[1] + 26, 430, smooth(f.u * 1.5)));

function binderHead(f: BedFrame, progress: number): Shape[] {
  const out: Shape[] = [];
  const yb = BED.y;
  // the head waits at the right; during the return of the roller it travels back above it
  const x = f.phase === 'recoat' ? lerp(430, BED.buildX[0] - 26, smooth(ramp(f.u, 0.82, 1))) : printX(f);
  out.push(box(16, 112, 452, 7, 'steel', { cyl: 'x', ...E(0.9) }));
  const hy = 124;
  out.push(box(x - 20, hy - 18, 40, 16, 'frame', E()), box(x - 14, hy - 2, 28, 46, 'die2', E()), poly([P(x - 14, hy + 44), P(x + 14, hy + 44), P(x + 9, hy + 58), P(x - 9, hy + 58)], 'tool', E()));
  out.push(box(x - 9, hy + 4, 18, 30, BOUND, { op: 0.75, ...E(0.7) }));
  const over = x > PL - 2 && x < PR + 2;
  if (f.phase === 'scan') {
    if (over) for (let i = 0; i < 6; i++) for (const dx of [-5, 0, 5]) {
      const u = mod(progress * 46 + i / 6 + hash(i, dx + 7) * 0.12, 1);
      out.push(circ(P(x + dx, lerp(hy + 60, yb - 1, u)), 1.5, BOUND));
    }
    out.push(vec(P(x - 32, hy - 28), P(x + 6, hy - 28), 'velocity'));
  }
  if (f.phase === 'dry') {
    const op = Math.min(1, f.u * 5, (1 - f.u) * 5);
    out.push(group([box(188, 150, 124, 10, 'copper', E(0.8)), ...Array.from({ length: 9 }, (_, i) => line(Array.from({ length: 13 }, (_, k) => P(198 + i * 13 + 2 * Math.sin(k * 1.2 + progress * 70), 165 + k * 5)), 'heat', 1, { op: 0.6 })), txt(250, 142, 'Infrared lamp dries the binder', 'middle', 'note')], { op }));
  }
  out.push(lead(P(x + 16, hy - 18), P(Math.min(x + 34, 372), 84), 'Binder print head', 'start'));
  return out;
}

// ───────────────────────────── panels ─────────────────────────────

function scanPanel(kind: 'sls' | 'lpbf' | 'ebm', g: AmValues, f: BedFrame): Shape[] {
  const { x, y, w, h } = P1;
  const S = 120;
  const k2 = S / g.a;
  const X = (v: number) => x + 18 + v * k2;
  const Y = (v: number) => y + 30 + (g.a - v) * k2;
  const done: Fill = kind === 'sls' ? POLY : 'work';
  const out: Shape[] = [box(X(0), Y(g.a), S, S, 'powder', E(0.6))];
  const pitch = g.a / f.nd;
  if (f.layer === 1 && f.phase !== 'recoat') for (let j = 0; j < f.nd; j++) out.push(line([P(X((j + 0.5) * pitch), Y(0)), P(X((j + 0.5) * pitch), Y(g.a))], 'muted', 0.6, { dash: '2 2' }));
  if (kind === 'ebm' && f.phase === 'heat') {
    const k = Math.floor(f.u * 26);
    for (let i = Math.max(0, k - 9); i <= k; i++) out.push(circ(P(X(g.a * (0.1 + 0.8 * hash(i, 3))), Y(g.a * (0.1 + 0.8 * hash(i, 5)))), 13, '#e8742a', { op: 0.34 * (1 - (k - i) / 10) }));
    out.push(txt(X(g.a / 2), Y(g.a * 0.62), 'preheating the bed', 'middle', 'note'));
  } else if (f.phase === 'scan') {
    const c: Pt[] = [];
    const s1 = f.contour * 4;
    for (let i = 0; i <= 40; i++) {
      const s = (s1 * i) / 40;
      const k = Math.min(3, Math.floor(s));
      const q = (s - k) * g.a;
      const p = [P(q, 0), P(g.a, q), P(g.a - q, g.a), P(0, g.a - q)][k];
      c.push(P(X(p.x), Y(p.y)));
    }
    out.push(line(c, 'heat', 2.2));
    const n = Math.floor(f.hatches);
    if (n > 0) {
      out.push(box(X(0), Y(g.a), Math.min(g.a, n * pitch + f.offset) * k2, S, done, { op: 0.9 }));
      for (let j = 0; j < n; j++) out.push(line([P(X(Math.min(g.a, (j + 0.5) * pitch + f.offset)), Y(0)), P(X(Math.min(g.a, (j + 0.5) * pitch + f.offset)), Y(g.a))], 'shade', 0.6, { op: 0.6 }));
    }
    if (f.hatches > 0 && f.hatches < f.nd) {
      const xj = X(f.spot.x);
      out.push(line([P(xj, n % 2 === 0 ? Y(0) : Y(g.a)), P(xj, Y(f.spot.y))], 'heat', Math.max(1.2, pitch * k2 * 0.8)));
    }
    out.push(glow(P(X(f.spot.x), Y(f.spot.y)), 7), circ(P(X(f.spot.x), Y(f.spot.y)), 2.4, 'force'));
  } else {
    // the layer melted before, covered by the new powder as the blade passes
    const over = f.lifted ? 1 : ramp(f.blade, PL, PR);
    if (over < 1) {
      const c = clipTo([P(X(g.a * over), Y(g.a)), P(X(g.a), Y(g.a)), P(X(g.a), Y(0)), P(X(g.a * over), Y(0))], [
        box(X(0), Y(g.a), S, S, done, { op: 0.9 }),
        ...Array.from({ length: f.nd }, (_, j) => Math.min(g.a, (j + (f.layer === 1 ? 0.5 : 1)) * pitch)).map((q) => line([P(X(q), Y(0)), P(X(q), Y(g.a))], 'shade', 0.6, { op: 0.6 })),
      ]);
      out.push(c, line([P(X(0), Y(0)), P(X(0), Y(g.a)), P(X(g.a), Y(g.a)), P(X(g.a), Y(0)), P(X(0), Y(0))], 'edge', 0.6));
    }
    out.push(txt(X(g.a / 2), Y(g.a * 0.62), kind === 'sls' ? 'spreading powder' : 'recoating', 'middle', 'note'));
  }
  out.push(line([P(X(0) - 6, Y(g.a / 2)), P(X(g.a) + 6, Y(g.a / 2))], 'muted', 0.7, { dash: '6 3 1 3' }), txt(X(0) - 8, Y(g.a / 2) + 3, 'A', 'end', 'note'));
  const tx = x + 18 + S + 14;
  const nh = hatchCount(g.a, g.h);
  out.push(
    txt(tx, y + 40, `a = ${mm(g.a)}`, 'start', 'note'),
    txt(tx, y + 58, `${nh} hatches,`, 'start', 'note'),
    txt(tx, y + 71, `h = ${mm(g.h)}`, 'start', 'note'),
    ...(nh > f.nd ? [txt(tx, y + 84, `(${f.nd} drawn)`, 'start', 'note')] : []),
    txt(tx, y + 102, `v_s = ${fmt(g.vs, 3)} mm/s`, 'start', 'note'),
    txt(tx, y + 120, f.layer === 1 ? 'tracks between' : 'next layer: tracks', 'start', 'note'),
    txt(tx, y + 133, f.layer === 1 ? 'those below' : 'between these', 'start', 'note'),
  );
  return inset(x, y, w, h, `Scan of layer ${g.n + f.layer}, plan view`, out);
}

function energyPanel(g: AmValues, power: number, window: boolean): Shape[] {
  const Ev = power / g.Vdot;
  const pMax = power * 2;
  const eMax = Math.max(Ev * 2, window ? 130 : 0);
  const s = { x: [0, pMax] as [number, number], y: [0, eMax] as [number, number], left: 40 };
  const { x, y, w, h } = P2;
  const extra: Shape[] = [];
  if (window) {
    const X0 = x + 40;
    const X1 = x + w - 14;
    const Y = (e: number) => y + h - 28 + ((y + 36 - (y + h - 28)) * e) / eMax;
    extra.push(box(X0, Y(100), X1 - X0, Y(50) - Y(100), 'heat', { op: 0.16 }), txt(X0 + 4, Y(100) + 11, 'often 50–100 for metals', 'start', 'note'));
  }
  return plotPanel(x, y, w, h, 'Energy density E_v = P / (v_s h Δz)', {
    ...s, xLabel: 'beam power P (W)', yLabel: 'E_v (J/mm³)',
    xTicks: [[0, '0'], [power, fmt(power, 3)], [pMax, fmt(pMax, 3)]],
    yTicks: niceTicks(eMax, 3),
    curves: [{ pts: [[0, 0], [pMax, Math.min(eMax, 2 * Ev)]] }],
    live: [{ at: [power, Ev], text: `${fmt(Ev, 3)} J/mm³`, dx: 8, dy: 14 }],
  }, extra);
}

/** Polymer powder: the bed stays between crystallization and melting, the laser only adds the last step. */
function windowPanel(f: BedFrame): Shape[] {
  const { x, y, w, h } = P2;
  const T = (t: number) => {
    // time in layers after the laser has passed a point of the first layer drawn
    const heat = 1.32 * Math.exp(-((t - 1) * (t - 1)) / (t < 1 ? 0.004 : 0.05));
    const cool = t > 4 ? -1.9 * (1 - Math.exp(-(t - 4) / 1.6)) : 0;
    return 0.42 + heat * (t < 1 ? 1 : 1) * 0.66 + cool * 0.42;
  };
  const pts = Array.from({ length: 121 }, (_, i): [number, number] => [(7 * i) / 120, T((7 * i) / 120)]);
  const passed = f.phase === 'scan' ? 0.4 + (f.hatches / f.nd) * 1.2 : f.u * 0.4;
  const t = Math.min(3, f.layer * 1.6 + passed);
  const Y0 = y + h - 28;
  const Y1 = y + 36;
  const X0 = x + 14;
  const yOf = (v: number) => Y0 + ((Y1 - Y0) * (v + 0.45)) / 1.85;
  return plotPanel(x, y, w, h, 'Temperature of a powder grain (qualitative)', {
    x: [0, 7], y: [-0.45, 1.4], left: 14, xLabel: 'time: layers, then slow cooling', yLabel: 'T',
    hRef: [[0.62, 'melting', 'end'], [0.12, 'crystallization', 'end']],
    curves: [{ pts, color: 'heat' }],
    live: [{ at: [t, T(t)] }],
  }, [box(X0, yOf(0.62), w - 28, yOf(0.12) - yOf(0.62), 'heat', { op: 0.13 }), txt(X0 + 74, yOf(0.42) - 4, 'powder bed', 'start', 'note')]);
}

/** Grains of the new layer; the binder fills the share S of the pores between them. */
function porePanel(b: BinderValues, f: BedFrame): Shape[] {
  const { x, y, w, h } = P1;
  const r = 14.5;
  const top = y + 66;
  const out: Shape[] = [];
  const grains: { c: Pt; r: number }[] = [];
  // hexagonal rows, slightly disturbed
  for (let j = 0; j < 5; j++) for (let i = -1; i < 10; i++) grains.push({ c: P(x + 8 + i * 2 * r * 1.03 + (j % 2) * r + (hash(i, j) - 0.5) * 3, top + r + j * r * 1.76 + (hash(j, i + 20) - 0.5) * 2.4), r: r * (0.86 + 0.14 * hash(i + 30, j)) });
  const soak = f.phase === 'scan' ? ramp(f.u, 0.3, 0.75) : f.phase === 'dry' ? 1 : f.layer === 1 ? 1 - ramp(f.u, 0, 0.12) : 0;
  // binder sinks into the pores from above
  const deep = 74 * soak;
  if (soak > 0) out.push(clipTo([P(x + 34, top - 2), P(x + w - 34, top - 2), P(x + w - 34 - 6, top + deep), P(x + 34 + 6, top + deep)], [box(x, top, w, h, BOUND, { op: Math.min(1, 0.25 + 0.6 * b.S) })]));
  for (const q of grains) out.push(circ(q.c, q.r, 'steel', { ...E(0.8), ball: true }));
  // necks of binder at the contacts
  if (soak > 0) grains.forEach((q, i) => grains.slice(i + 1).forEach((o) => {
    const d = Math.hypot(q.c.x - o.c.x, q.c.y - o.c.y);
    const m = P((q.c.x + o.c.x) / 2, (q.c.y + o.c.y) / 2);
    if (d < 2.35 * r && m.y < top + deep && m.x > x + 40 && m.x < x + w - 40) out.push(line([P(q.c.x + (o.c.x - q.c.x) * 0.42, q.c.y + (o.c.y - q.c.y) * 0.42), P(q.c.x + (o.c.x - q.c.x) * 0.58, q.c.y + (o.c.y - q.c.y) * 0.58)], BOUND, 3 + 5 * Math.min(1, b.S) * soak, { cap: 'round' }));
  }));
  // droplets
  if (f.phase === 'scan') for (let i = 0; i < 5; i++) {
    const u = ramp(f.u, 0.12 + i * 0.1, 0.34 + i * 0.1);
    if (u > 0 && u < 1) out.push(circ(P(x + 62 + i * 32, lerp(y + 34, top + 2, u * u)), 6.5, BOUND, E(0.7)));
  }
  out.push(box(x + 2, y + h - 21, w - 4, 19, 'var(--panel)'), txt(x + 8, y + h - 8, `grains ${fmt(b.phiG * 100, 3)} %, pores filled to ${fmt(b.S * 100, 3)} %`, 'start', 'note'));
  return inset(x, y, w, h, 'Grains and binder in the new layer (enlarged)', out);
}

/** Green part and sintered part to the same scale: the furnace closes the pores, the mass stays. */
function furnacePanel(b: BinderValues, progress: number): Shape[] {
  const { x, y, w, h } = P2;
  const kk = Math.min(118 / b.ag, 104 / b.Hg);
  const u = smooth(ramp(progress, 0.12, 0.88));
  const f = lerp(1, 1 - b.s, u);
  const cx = x + 82;
  const base = y + h - 16;
  const [wg, hg] = [b.ag * kk, b.Hg * kk];
  const out: Shape[] = [];
  out.push(box(cx - wg / 2, base - hg, wg, hg, 'none', { stroke: 'muted', w: 0.9, dash: '4 3' }));
  out.push(box(cx - (wg * f) / 2, base - hg * f, wg * f, hg * f, 'powder'), box(cx - (wg * f) / 2, base - hg * f, wg * f, hg * f, 'work', { op: 0.25 + 0.75 * u }), box(cx - (wg * f) / 2, base - hg * f, wg * f, hg * f, 'none', E()));
  out.push(line([P(x + 14, base), P(x + 152, base)], 'edge', 1.4));
  const phi = b.phiG / (f * f * f);
  const tx = x + 158;
  out.push(
    txt(tx, y + 40, 'dashed: green', 'start', 'note'),
    txt(tx, y + 53, `H_g = ${mm(b.Hg)}`, 'start', 'note'),
    txt(tx, y + 74, 'sintered', 'start', 'note'),
    txt(tx, y + 87, `H = ${mm(b.H0)}`, 'start', 'note'),
    txt(tx, y + 108, `s = ${fmt(b.s * 100, 3)} %`, 'start', 'note'),
    txt(tx, y + 129, 'density now', 'start', 'note'),
    txt(tx, y + 142, `${fmt(phi * 100, 3)} %`, 'start'),
  );
  return inset(x, y, w, h, 'Afterwards in the furnace, to scale', out);
}

// ───────────────────────────── drawing ─────────────────────────────

const VIEW: Record<Kind, string> = {
  sls: 'Section through the build chamber, laser sintering',
  lpbf: 'Section through the build chamber, laser powder bed fusion',
  ebm: 'Section through the vacuum chamber, electron-beam melting',
  binder: 'Section through the powder bed, binder jetting',
};
const PHASE: Record<Kind, Record<string, string>> = {
  sls: { recoat: 'platform lowers by Δz, roller spreads powder', scan: 'laser sinters contour and hatches' },
  lpbf: { recoat: 'platform lowers by Δz, recoater spreads powder', scan: 'laser melts contour and hatches' },
  ebm: { recoat: 'platform lowers by Δz, rake spreads powder', heat: 'defocused beam preheats the bed', scan: 'electron beam melts contour and hatches' },
  binder: { recoat: 'platform lowers by Δz, roller spreads powder', scan: 'print head glues the section', dry: 'lamp dries the binder' },
};

export function powderDrawing(g: AmValues, o: { power: number; volt?: number; heat?: number }, progress: number): AmDrawing {
  const kind = g.mode as Kind;
  const p = clamp(progress, 0, 1);
  const f = bedFrame(g, p);
  const { L, y: yb, buildX: [, b1] } = BED;
  const yPlat = yb + 112 + f.lowered * L;
  const head = kind === 'binder' ? binderHead(f, p) : kind === 'ebm' ? electronHead(g, f, o.volt ?? 60) : laserHead(kind, g, f, p);
  const notes: Shape[] = [
    ...(kind === 'ebm' ? [] : [txt(85, yb + 62, 'Powder supply', 'middle', 'note')]),
    txt(397, 322, 'Overflow', 'middle', 'note'),
    lead(P(b1 - 20, Math.min(366, yPlat + 5)), P(352, 360), 'Build platform', 'start'),
    txt(250, yb + 62, kind === 'binder' ? 'Green part' : 'Part', 'middle'),
    dim(P(b1 + 4, yb), P(b1 + 4, yb + L), -6, ''),
    txt(b1 + 10, yb + L + 12, `Δz ×${fmt(L / (g.dz * ((PR - PL) / g.a)), 2)}`, 'start', 'note'),
  ];
  const panels = kind === 'binder' ? [...porePanel(g as BinderValues, f), ...furnacePanel(g as BinderValues, p)] : [...scanPanel(kind, g, f), ...(kind === 'sls' ? windowPanel(f) : energyPanel(g, o.power, kind === 'lpbf'))];
  const Ev = o.power / g.Vdot;
  return {
    H,
    shapes: [main([...(kind === 'binder' ? [] : head), ...chamber(kind, f), ...spreader(kind, f), ...(kind === 'binder' ? head : []), ...notes]), ...panels],
    view: VIEW[kind],
    scale: 'Schematic, layer thickness enlarged',
    phase: PHASE[kind][f.phase] ?? '',
    stages: f.stages,
    hud: [
      ['Layer', `${g.n + f.layer} of ${g.N}, Δz = ${mm(g.dz)}`],
      ...(kind === 'binder'
        ? ([['Binder for the part', `${fmt((g as BinderValues).Vb / 1000, 3)} cm³`]] as [string, string][])
        : ([['Build rate V̇ = v_s h Δz', `${fmt(g.Vdot, 3)} mm³/s = ${fmt(g.Vdot * 3.6, 3)} cm³/h`], ['Energy density', `${fmt(Ev, 3)} J/mm³`]] as [string, string][])),
      ['Build time', `${fmt(g.t + (o.heat ?? 0), 3)} min for ${g.N} layers`],
      ['Time in these two layers', `${fmt(f.tNow, 3)} of ${fmt(f.T, 3)} s`],
    ],
    probe: bedProbe(g, p),
  };
}
