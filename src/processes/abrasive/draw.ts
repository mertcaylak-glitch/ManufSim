/**
 * Technical drawing of the grinding variants. Kinematics come from scene.ts (tested), every number on the sheet comes
 * from the grinding relations (grindValues = compute()).
 */
import { arcPts, type Pt } from '../../core/geometry2d';
import { fmt, fmtScaled, scaleForce, scalePower } from '../../core/format';
import { clamp, lerp } from '../../core/numeric';
import { rect, type Fill, type Scene, type Shape } from '../../core/shapes';
import { DEG, P, TAU, axis, box, circ, clipTo, dim, flow, grain, hash, inset, lead, line, mod, panel, poly, rotArrow, scaleBar, scatter, swarf, txt, vec, wheel } from '../../core/tech';
import { BLANCHARD, SHEET, blanchardFrame, centerlessFrame, cylExternalFrame, cylInternalFrame, grindFrame, tableFrame, type GrindValues, type TableFrame } from './scene';

export const W = SHEET.W;
const H = SHEET.H;
const MW = SHEET.main;
const PX = SHEET.px;
const PW = SHEET.pw;

export interface GrindDrawing extends Scene {
  H: number;
  scale: string;
}

const edge = (w = 1.1) => ({ stroke: 'edge' as const, w });
const um = (mm: number) => `${fmt(mm * 1000, 3)} µm`;
const mm = (v: number) => `${fmt(v, 3)} mm`;

// ───────────────────────────── shared parts ─────────────────────────────

/** Wheel guard over the upper part of a wheel. */
function guard(c: Pt, r: number, from = Math.PI - 0.32, to = TAU + 0.32): Shape {
  return poly([...arcPts(c.x, c.y, r + 15, from, to, 40), ...arcPts(c.x, c.y, r + 5, to, from, 40)], 'frame', edge());
}

/** Coolant nozzle at `at` aiming at `to`, with the jet. */
function coolant(at: Pt, to: Pt, t: number, w = 7): Shape[] {
  const L = Math.hypot(to.x - at.x, to.y - at.y);
  const u = P((to.x - at.x) / L, (to.y - at.y) / L);
  const n = P(-u.y, u.x);
  const back = P(at.x - u.x * 34, at.y - u.y * 34);
  const q = (p: Pt, s: number) => P(p.x + n.x * s, p.y + n.y * s);
  return [
    poly([q(back, w), q(at, w * 0.55), q(at, -w * 0.55), q(back, -w)], 'steel', edge(0.9)),
    poly([q(at, w * 0.4), q(to, w * 0.75), q(to, -w * 0.75), q(at, -w * 0.4)], 'fluid', { op: 0.85 }),
    ...flow([at, to], t * 260, { stroke: 'velocity', gap: 14, len: 6, w: 1, op: 0.7 }),
  ];
}

/**
 * Contact zone of one grain path with the undeformed chip, heights enlarged. up: up-grinding (grain moves from the
 * finished surface up to the uncut surface, the chip starts at zero thickness); otherwise down-grinding (mirrored).
 */
function chipPanel(x: number, y: number, w: number, h: number, g: GrindValues, progress: number, up: boolean): Shape[] {
  const Lx = w - 78;
  const dpx = clamp(h * 0.32, 30, 46);
  const yb = y + h - 30;
  const xb = x + w - 30;
  const xa = xb - Lx;
  const Ev = dpx / g.d;
  const Eh = Lx / g.l;
  const tTrue = g.t * Ev;
  const tpx = Math.max(3, tTrue);
  const s = (tpx * Lx) / (2 * dpx);
  const m = (q: number) => (up ? q : 2 * (x + w / 2) - q);
  const yPath = (q: number) => yb - dpx * ((xb - q) / Lx) ** 2;
  const yPrev = (q: number) => Math.min(yb, yPath(q - s));
  const ix = Array.from({ length: 41 }, (_, i) => lerp(xa, xb, i / 40));
  const cyc = mod(progress * 9, 1);
  const xg = xb - cyc * (Lx + 14);
  const out: Shape[] = [];
  // work, with material lines that move with the table (v_w ≪ V)
  const uncut = (q: number) => Math.max(yb - dpx, q < xg ? yPrev(q) : yPath(q));
  const work = [P(m(x), yb - dpx), ...ix.map((q) => P(m(q), uncut(q))), P(m(x + w), yb), P(m(x + w), y + h), P(m(x), y + h)];
  out.push(poly(work, 'work', edge(1)));
  const shift = (progress * 9 * s) % 22;
  const lines: Shape[] = [];
  for (let q = x - 22 + shift; q < x + w + 22; q += 22) lines.push(line([P(m(q), yb - dpx - 2), P(m(q), y + h)], 'shade', 0.7, { op: 0.45 }));
  out.push(clipTo(work, lines), poly(work, 'none', edge(1)));
  // the chip that the grain is lifting off
  if (xg > xa - 6 && xg < xb) {
    const ahead = ix.filter((q) => q > xg && q < xb);
    const chip = [...ahead.map((q) => P(m(q), yPath(q))), ...[...ahead].reverse().map((q) => P(m(q), Math.max(yb - dpx, yPrev(q))))];
    if (chip.length > 2) out.push(poly(chip, 'chip', edge(0.8)));
  }
  // wheel periphery: bond with grains on the extended contact arc
  const arc = Array.from({ length: 41 }, (_, i) => lerp(xa - 30, xb + 40, i / 40));
  const ySurf = (q: number) => (q <= xb ? yPath(q) : yb - dpx * ((q - xb) / Lx) ** 2) - 7;
  out.push(poly([...arc.map((q) => P(m(q), ySurf(q))), ...[...arc].reverse().map((q) => P(m(q), ySurf(q) - 26))], 'wheel', { stroke: 'edge', w: 0.9 }));
  for (let i = -1; i <= 2; i++) {
    const q = xg + i * (Lx * 0.55);
    if (q < xa - 26 || q > xb + 36) continue;
    const c = P(m(q), (q <= xb ? yPath(q) : yb - dpx * ((q - xb) / Lx) ** 2) - 6);
    const gr = grain(c, 7.5, 3 + i, 0.4);
    out.push(poly(gr, '#8b5e4a', edge(0.9)));
  }
  if (cyc > 0.86) out.push(...swarf(P(m(xa - 4), yb - dpx - 2), up ? Math.PI + 0.5 : -0.5, (cyc - 0.86) * 3, { n: 4, speed: 50, g: 30 }));
  out.push(
    dim(P(m(xa), yb - dpx - 37), P(m(xb), yb - dpx - 37), 0.1, `l = √(D_e d) = ${mm(g.l)}`),
    line([P(m(xa), yb - dpx - 35), P(m(xa), yb - dpx - 2)], 'ink', 0.5, { dash: '2 2' }),
    line([P(m(xb), yb - dpx - 35), P(m(xb), yb - 2)], 'ink', 0.5, { dash: '2 2' }),
    dim(P(m(xa - 10), yb - dpx), P(m(xa - 10), yb), up ? 8 : -8, ''),
    txt(m(xa - 10) + (up ? -4 : 4), yb - dpx / 2 + 3, 'd', up ? 'end' : 'start'),
    lead(P(m(xa + 5), yb - dpx + tpx * 0.5), P(m(x + 10), y + 28), `t = ${um(g.t)}${tTrue < 3 ? ' (thickened)' : ''}`, up ? 'start' : 'end'),
    vec(P(m(x + w / 2 - 20), y + h - 10), P(m(x + w / 2 + 6), y + h - 10), 'velocity'),
    txt(m(x + w / 2 + 12), y + h - 6, 'v_w', up ? 'start' : 'end', 'note'),
  );
  const ex = Ev / Eh;
  return inset(x, y, w, h, `${up ? 'Up' : 'Down'}-grinding chip, heights ×${fmt(ex, 2)}`, out);
}

// ───────────────────────────── table grinding ─────────────────────────────

function tableMain(f: TableFrame, g: GrindValues, kind: 'traverse' | 'plunge' | 'single', progress: number): Shape[] {
  const out: Shape[] = [];
  const yBot = f.yTop + 44;
  const xEnd = f.xWork + f.wWork;
  const c = P(f.xWheel, f.yCenter);
  // table and magnetic chuck
  out.push(box(f.xWork - 70, yBot + 16, f.wWork + 140, 18, 'steel', edge()));
  for (let q = f.xWork - 60; q < xEnd + 70; q += 40) out.push(box(q, yBot + 20, 14, 6, 'bg', { stroke: 'edge', w: 0.6 }));
  out.push(box(f.xWork - 12, yBot, f.wWork + 24, 16, 'frame', edge()));
  for (let q = f.xWork - 6; q < xEnd + 10; q += 9) out.push(line([P(q, yBot + 2), P(q, yBot + 14)], 'brass', 1.4, { op: 0.8 }));
  // tracks still to be ground (behind the drawing plane) and the groove wall
  const behind = kind !== 'traverse' || f.stroke < f.strokes - 1 || !(f.u >= 1 || f.dwell);
  if (behind) out.push(box(f.xWork, f.yTop, f.wWork, (kind === 'traverse' ? f.yGround : yBot) - f.yTop, 'work', { stroke: 'edge', w: 0.6, op: 0.5 }));
  const surf = [P(f.xWork, yBot), ...f.surface, P(xEnd, yBot)];
  const front = kind === 'traverse' && f.stroke > 0;
  if (front) out.push(poly(surf, 'work', { op: 0.82, stroke: 'edge', w: 0.7 }));
  // wheel, guard, spindle
  out.push(...wheel(c, f.rW, f.angle), guard(c, f.rW), ...rotArrow(c, f.rW * 0.62, -2.4, -1.3));
  const body = front ? [P(f.xWork, yBot), P(f.xWork, f.yGround), P(xEnd, f.yGround), P(xEnd, yBot)] : surf;
  out.push(poly(body, 'work', edge()));
  // ground surface
  const gx0 = front ? f.xWork : f.dir > 0 ? f.groundFrom : f.xWork;
  const gx1 = front ? xEnd : f.dir > 0 ? xEnd : f.groundFrom;
  if (gx1 - gx0 > 1) out.push(line([P(gx0, f.yGround), P(gx1, f.yGround)], 'fresh', 2.2));
  // coolant into the gap where the wheel periphery enters the contact, sparks where the grains leave it
  const inlet = f.dir > 0 ? P(f.xWheel + 6, f.yGround - 3) : P(f.xWheel + f.a + 4, f.yUncut - 3);
  out.push(...coolant(P(f.xWheel + f.rW * 0.95 + 26, f.yUncut - 38), inlet, progress));
  if (f.contact) out.push(...swarf(f.sparkFrom, f.sparkDir, progress * 26, { n: 16, speed: 110, spread: 0.45, g: 50 }));
  // motion and dimensions
  const vy = yBot + 50;
  const xv = clamp(f.xWork + f.wWork / 2, 128, MW - 222); // clear of the edge and of the label of the chuck
  if (!f.dwell) out.push(vec(P(xv - f.dir * 24, vy), P(xv + f.dir * 24, vy), 'velocity'), txt(xv + f.dir * 30, vy + 4, `v_w = ${fmt(g.vw, 3)} m/min`, f.dir > 0 ? 'start' : 'end'));
  else out.push(txt(xv, vy + 4, kind === 'plunge' ? 'reversal, wheel feeds down by d' : 'reversal, cross-feed f', 'middle', 'note'));
  out.push(txt(c.x, f.yCenter - f.rW - 24, `V = ${fmt(g.V, 3)} m/s`, 'middle'));
  out.push(lead(P(c.x - f.rW * 0.5, c.y + f.rW * 0.62), P(20, f.yCenter - f.rW * 0.86), `Wheel Ø${fmt(g.D, 3)} × ${fmt(g.w, 3)} mm`, 'start'));
  out.push(lead(P(xEnd - 8, yBot + 8), P(MW - 10, yBot + 64), 'Magnetic chuck', 'end'));
  out.push(lead(P(f.xWheel + f.rW * 0.95 + 8, f.yUncut - 30), P(f.xWheel + f.rW + 52, f.yUncut - 64), 'Coolant', 'start'));
  if (f.contact) {
    const xd = f.dir > 0 ? f.xWheel - f.a - 14 : f.xWheel + f.a + 14;
    out.push(dim(P(xd, f.yUncut), P(xd, f.yGround), f.dir > 0 ? 6 : -6, ''), txt(xd + (f.dir > 0 ? -10 : 10), f.yGround + 16, `d ×${fmt(f.enlarge, 2)}`, 'middle', 'note'));
  }
  return out;
}

/** Plan view of traverse grinding: tracks side by side, the wheel steps across at every reversal. */
function planTracks(x: number, y: number, w: number, h: number, f: TableFrame): Shape[] {
  const sc = 0.5;
  const tw = 30;
  const xc = x + w / 2;
  const yW = y + 46;
  const L = f.wWork * sc;
  const x0 = xc + (f.xWork - f.xWheel) * sc;
  const out: Shape[] = [box(x0 - 14, yW - 12, L + 28, 3 * tw + 24, 'steel', edge(0.8)), box(x0, yW, L, 3 * tw, 'work', edge())];
  const row = (j: number) => yW + (2 - j) * tw;
  const doneNow = f.u >= 1 || f.dwell;
  for (let j = 0; j < 3; j++) {
    let a = x0;
    let b = x0;
    if (j < f.stroke || (j === f.stroke && doneNow)) b = x0 + L;
    else if (j === f.stroke) [a, b] = f.dir > 0 ? [clamp(xc, x0, x0 + L), x0 + L] : [x0, clamp(xc, x0, x0 + L)];
    if (b - a > 0.5) {
      out.push(box(a, row(j), b - a, tw, 'fresh', { stroke: 'edge', w: 0.5 }));
      for (let k = 1; k < 6; k++) out.push(line([P(a, row(j) + (k * tw) / 6), P(b, row(j) + (k * tw) / 6)], 'shade', 0.5, { op: 0.5 }));
    }
  }
  const yWheel = row(f.stroke) - (f.cross ?? 0) * tw;
  out.push(box(xc - f.rW * sc, yWheel - 2, 2 * f.rW * sc, tw + 4, 'wheel', { stroke: 'edge', w: 1, op: 0.9 }), axis(P(xc, yWheel - 10), P(xc, yWheel + tw + 10)));
  out.push(dim(P(x0 + L + 18, row(1)), P(x0 + L + 18, row(1) + tw), -6, ''), txt(x0 + L + 30, row(1) + tw / 2 + 3, 'f', 'start', 'note'));
  out.push(vec(P(xc - 30 * f.dir, y + h - 14), P(xc + 30 * f.dir, y + h - 14), 'velocity'), txt(x + 10, y + h - 10, `stroke ${f.stroke + 1} of ${f.strokes}`, 'start', 'note'));
  return inset(x, y, w, h, 'Plan view, cross-feed f at each reversal', out);
}

function grooveSection(x: number, y: number, w: number, h: number, f: TableFrame, g: GrindValues, creep: boolean): Shape[] {
  const xc = x + w / 2;
  const yT = y + 62;
  // the groove at the wheel axis gets one depth of cut deeper as soon as the work arrives there
  const inside = f.dir > 0 ? f.xWork + f.wWork >= f.xWheel : f.xWork <= f.xWheel;
  const passes = f.stroke + (inside ? 1 : 0);
  const step = f.yGround - f.yUncut;
  const half = clamp(g.w * 0.9, 16, 50);
  const out: Shape[] = [];
  const shape = (dd: number): Pt[] => (creep ? [P(xc - half, yT), ...arcPts(xc, yT + dd - half, half, Math.PI, 0, 24).map((q) => P(q.x, Math.max(yT, q.y))), P(xc + half, yT)] : [P(xc - half, yT), P(xc - half, yT + dd), P(xc + half, yT + dd), P(xc + half, yT)]);
  const cut = passes * step;
  const work = poly([P(x + 18, yT), ...shape(cut), P(x + w - 18, yT), P(x + w - 18, y + h - 10), P(x + 18, y + h - 10)], 'work', edge());
  const wb = yT + f.yCenter + f.rW - f.yTop;
  const wheelIn = poly(creep ? [P(xc - half, y + 18), P(xc - half, wb - half), ...arcPts(xc, wb - half, half, Math.PI, 0, 24), P(xc + half, wb - half), P(xc + half, y + 18)] : [P(xc - half, y + 18), P(xc - half, wb), P(xc + half, wb), P(xc + half, y + 18)], 'wheel', { stroke: 'edge', w: 1.1, op: 0.85 });
  // while the work is clear of it, the wheel stands behind the plane of the section
  out.push(...(inside && !f.dwell ? [work, wheelIn] : [wheelIn, work]));
  out.push(axis(P(xc, y + 18), P(xc, y + h - 16)));
  out.push(dim(P(xc - half, y + h - 34), P(xc + half, y + h - 34), 0.1, `w = ${fmt(g.w, 3)} mm`));
  if (passes > 0) out.push(dim(P(xc + half + 12, yT), P(xc + half + 12, yT + cut), -8, ''), txt(xc + half + 20, yT - 7, creep ? `d = ${mm(g.d)}` : `${passes}·d`, 'start'));
  return inset(x, y, w, h, creep ? 'Section across the slot, wheel dressed to form' : 'Section across the groove', out);
}

// ───────────────────────────── cylindrical, centreless ─────────────────────────────

function externalMain(g: GrindValues, progress: number): Shape[] {
  const f = cylExternalFrame(g.D, g.Dw, g.N, progress, g.vw);
  const cW = P(f.xW, f.yC);
  const cK = P(f.xWk, f.yC);
  const out: Shape[] = [axis(P(10, f.yC), P(MW - 10, f.yC)), ...wheel(cW, f.rW, f.angleW), guard(cW, f.rW, Math.PI * 0.62, Math.PI * 1.9), ...rotArrow(cW, f.rW * 0.62, -2.4, -1.3)];
  // work between centres: index marks turn with the work
  out.push(circ(cK, f.rWk, 'work', edge(1.2)));
  for (let i = 0; i < 3; i++) {
    const a = (f.angleWk * DEG) + (i * TAU) / 3;
    out.push(line([P(cK.x + f.rWk * 0.3 * Math.cos(a), cK.y + f.rWk * 0.3 * Math.sin(a)), P(cK.x + f.rWk * 0.86 * Math.cos(a), cK.y + f.rWk * 0.86 * Math.sin(a))], i === 0 ? 'accent' : 'shade', i === 0 ? 2 : 0.9, { cap: 'round' }));
  }
  out.push(circ(cK, Math.max(3, f.rWk * 0.16), 'steel', edge(0.9)), axis(P(cK.x, f.yC - f.rWk - 14), P(cK.x, f.yC + f.rWk + 14)), ...rotArrow(cK, f.rWk + 12, -1.0, 0.1));
  out.push(...coolant(P(f.contactX + 46, f.yC - 92), P(f.contactX + 2, f.yC - 8), progress));
  out.push(...swarf(P(f.contactX, f.yC + 2), Math.PI / 2 + 0.35, progress * 26, { n: 16, speed: 100, spread: 0.4, g: 30 }));
  out.push(vec(P(f.xW - 30, f.yC + f.rW + 26), P(f.xW + 10, f.yC + f.rW + 26), 'velocity'), txt(f.xW + 16, f.yC + f.rW + 30, 'infeed', 'start', 'note'));
  out.push(
    txt(f.xW, f.yC - f.rW - 24, `V = ${fmt(g.V, 3)} m/s`),
    txt(cK.x + f.rWk + 22, f.yC + 4, `v_w = ${fmt(g.vw, 3)} m/min`, 'start'),
    lead(P(f.xW - f.rW * 0.55, f.yC + f.rW * 0.58), P(20, f.yC + f.rW + 60), `Wheel Ø${fmt(g.D, 3)} mm`, 'start'),
    lead(P(cK.x + f.rWk * 0.5, f.yC + f.rWk * 0.6), P(MW - 8, f.yC + f.rWk + 52), `Work Ø${fmt(g.Dw, 3)} mm between centres`, 'end'),
    lead(P(f.contactX, f.yC), P(f.contactX + 70, f.yC - 120), `D_e = D·D_w/(D + D_w) = ${mm(g.De)}`, 'start'),
  );
  return out;
}

function externalPlan(x: number, y: number, w: number, h: number, g: GrindValues, progress: number): Shape[] {
  const yc = y + h / 2 + 18;
  const r = 20;
  const x0 = x + 34;
  const x1 = x + w - 34;
  const ww = clamp(g.w * 0.8, 14, 48);
  const u = clamp(progress, 0, 1);
  const xw = lerp(x0 + ww / 2, x1 - ww / 2, u);
  const dd = 3;
  const out: Shape[] = [
    box(xw - ww / 2, y + 18, ww, yc - r - 1 - (y + 18), 'wheel', edge()),
    poly([P(x0, yc - r - dd), P(xw - ww / 2, yc - r - dd), P(xw - ww / 2, yc - r), P(x1, yc - r), P(x1, yc + r), P(xw - ww / 2, yc + r), P(xw - ww / 2, yc + r + dd), P(x0, yc + r + dd)].map((q) => q), 'work', { stroke: 'edge', w: 1, cyl: 'x' }),
  ];
  // the ground part is the one the wheel has passed (it traverses from left to right)
  out[1] = poly([P(x0, yc - r), P(xw, yc - r), P(xw, yc + r), P(x0, yc + r)], 'fresh', { stroke: 'edge', w: 1, cyl: 'x' });
  out.push(poly([P(xw, yc - r - dd), P(x1, yc - r - dd), P(x1, yc + r + dd), P(xw, yc + r + dd)], 'work', { stroke: 'edge', w: 1, cyl: 'x' }));
  for (const [cx, s] of [[x0, -1], [x1, 1]] as const) out.push(poly([P(cx, yc), P(cx + s * 14, yc - 9), P(cx + s * 14, yc + 9)], 'steel', edge(0.9)), box(s < 0 ? cx - 34 : cx + 14, yc - 11, 20, 22, 'frame', edge(0.9)));
  out.push(box(x0 + 2, yc - r - 12, 8, 2 * r + 24, 'steel', edge(0.8)), axis(P(x + 6, yc), P(x + w - 6, yc)));
  out.push(vec(P(xw - 16, y + h - 12), P(xw + 16, y + h - 12), 'velocity'), txt(xw + (u < 0.5 ? 22 : -22), y + h - 8, 'traverse', u < 0.5 ? 'start' : 'end', 'note'));
  out.push(txt(x0 + 14, yc + r + 18, 'dog', 'start', 'note'));
  return inset(x, y, w, h, 'Plan view, wheel traverses along the work', out);
}

function internalMain(g: GrindValues, progress: number): Shape[] {
  const f = cylInternalFrame(g.D, g.Dw, g.N, progress, g.vw);
  const cB = P(f.xBore, f.yC);
  const cW = P(f.xW, f.yC);
  const rO = f.rBore + 30;
  const out: Shape[] = [axis(P(cB.x - rO - 50, f.yC), P(MW - 10, f.yC)), axis(P(cB.x, f.yC - rO - 50), P(cB.x, f.yC + rO + 50))];
  // three-jaw chuck turning with the work
  out.push(circ(cB, rO + 34, 'frame', edge()));
  for (let i = 0; i < 3; i++) {
    const a = f.angleBore * DEG + (i * TAU) / 3 - Math.PI / 2;
    const rad = P(Math.cos(a), Math.sin(a));
    const tn = P(-rad.y, rad.x);
    const q = (r: number, s: number) => P(cB.x + rad.x * r + tn.x * s, cB.y + rad.y * r + tn.y * s);
    out.push(poly([q(rO - 2, -11), q(rO + 30, -11), q(rO + 30, 11), q(rO - 2, 11)], 'tool', { stroke: 'edge', w: 1, rot: f.angleBore }));
  }
  out.push(poly(arcPts(cB.x, cB.y, rO, 0, TAU, 72), 'work', { holes: [arcPts(cB.x, cB.y, f.rBore, 0, TAU, 72)], stroke: 'edge', w: 1.2 }));
  out.push(circ(cB, f.rBore, 'shade', { op: 0.14 }));
  for (let i = 0; i < 2; i++) {
    const a = f.angleBore * DEG + i * Math.PI;
    out.push(line([P(cB.x + (f.rBore + 4) * Math.cos(a), cB.y + (f.rBore + 4) * Math.sin(a)), P(cB.x + (rO - 4) * Math.cos(a), cB.y + (rO - 4) * Math.sin(a))], i === 0 ? 'accent' : 'shade', i === 0 ? 2 : 1, { cap: 'round' }));
  }
  out.push(...wheel(cW, f.rW, f.angleW, { grains: f.rW > 14 }), ...rotArrow(cB, rO + 44, -2.2, -2.9));
  out.push(...swarf(P(f.contactX - 2, f.yC + 2), Math.PI / 2 + 0.9, progress * 26, { n: 12, speed: Math.min(70, f.rBore * 0.8), spread: 0.4, g: 20 }));
  out.push(
    txt(cB.x, f.yC - rO - 52, `v_w = ${fmt(g.vw, 3)} m/min`),
    lead(P(cW.x - f.rW * 0.4, cW.y - f.rW * 0.5), P(MW - 8, f.yC - rO - 34), `Wheel Ø${fmt(g.D, 3)} mm`, 'end'),
    lead(P(cB.x - rO + 10, cB.y + 18), P(20, f.yC + rO + 46), `Bore Ø${fmt(g.Dw, 3)} mm in a three-jaw chuck`, 'start'),
    lead(P(f.contactX, f.yC), P(MW - 12, f.yC + rO + 46), `D_e = D·D_w/(D_w − D) = ${mm(g.De)}`, 'end'),
  );
  return out;
}

function internalSection(x: number, y: number, w: number, h: number, g: GrindValues, progress: number): Shape[] {
  const yc = y + h / 2 + 10;
  const rb = 42;
  const wall = 18;
  const xa = x + 54;
  const xb = x + w - 40;
  const rw = clamp(rb * (g.D / g.Dw), 8, rb - 6);
  const ww = clamp(g.w * 0.8, 16, 44);
  const osc = (1 - Math.cos(progress * TAU * 3)) / 2;
  const xw = lerp(xa + ww / 2 + 4, xb - ww / 2 - 4, osc);
  const out: Shape[] = [box(x + 14, yc - rb - wall - 20, 40, 2 * (rb + wall + 20), 'frame', edge())];
  for (const s of [-1, 1]) out.push(box(xa, s < 0 ? yc - rb - wall : yc + rb, xb - xa, wall, 'work', edge()), box(xa - 12, s < 0 ? yc - rb - wall - 16 : yc + rb + wall, 30, 16, 'tool', edge(0.9)));
  out.push(box(xa, yc - rb, xb - xa, 2 * rb, 'shade', { op: 0.12 }));
  // the wheel runs on the lower wall (the contact of the end view seen from above)
  out.push(box(xw - ww / 2, yc + rb - 2 * rw, ww, 2 * rw, 'wheel', edge()), box(xw + ww / 2, yc + rb - rw - 4, x + w - (xw + ww / 2), 8, 'steel', { cyl: 'x', ...edge(0.9) }));
  out.push(axis(P(x + 8, yc), P(x + w - 8, yc)), vec(P(xw - 18, y + 28), P(xw + 18, y + 28), 'velocity', undefined, 1.4));
  out.push(lead(P(xw + ww / 2 + 14, yc + rb - rw), P(x + w - 12, y + h - 5), 'Wheel on a quill', 'end'));
  return inset(x, y, w, h, 'Axial section, wheel oscillates along the bore', out);
}

function centerlessMain(g: GrindValues, progress: number): Shape[] {
  const f = centerlessFrame(g.D, g.N, progress, g.Dw);
  const cG = P(f.xG, f.yG);
  const cR = P(f.xR, f.yG);
  const cw = P(f.xw, f.yw);
  const out: Shape[] = [axis(P(10, f.yG), P(MW - 6, f.yG)), ...wheel(cG, f.rW, f.angleG), guard(cG, f.rW, Math.PI * 0.62, Math.PI * 1.9), ...rotArrow(cG, f.rW * 0.6, -2.4, -1.3)];
  out.push(circ(cR, f.rR, 'rubber', { stroke: 'edge', w: 1.2, rot: f.angleR }), circ(cR, f.rR * 0.4, 'steel', { ...edge(1), ball: true }), ...rotArrow(cR, f.rR * 0.62, -2.4, -1.3));
  for (let i = 0; i < 4; i++) {
    const a = f.angleR * DEG + (i * TAU) / 4;
    out.push(line([P(cR.x + f.rR * 0.45 * Math.cos(a), cR.y + f.rR * 0.45 * Math.sin(a)), P(cR.x + f.rR * 0.9 * Math.cos(a), cR.y + f.rR * 0.9 * Math.sin(a))], i === 0 ? 'accent' : 'edge', i === 0 ? 2 : 0.8, { op: i === 0 ? 1 : 0.5 }));
  }
  out.push(poly(f.blade, 'die', edge()));
  out.push(circ(cw, f.rWk, 'work', edge(1.2)));
  for (let i = 0; i < 2; i++) {
    const a = f.angleW * DEG + i * Math.PI;
    out.push(line([P(cw.x + f.rWk * 0.2 * Math.cos(a), cw.y + f.rWk * 0.2 * Math.sin(a)), P(cw.x + f.rWk * 0.85 * Math.cos(a), cw.y + f.rWk * 0.85 * Math.sin(a))], i === 0 ? 'accent' : 'shade', i === 0 ? 2 : 1, { cap: 'round' }));
  }
  out.push(...rotArrow(cw, f.rWk + 9, -0.6, -2.0));
  out.push(...coolant(P(f.contactG.x - 46, f.contactG.y - 92), P(f.contactG.x - 1, f.contactG.y - 8), progress));
  out.push(...swarf(P(f.contactG.x, f.contactG.y + 3), Math.PI / 2 - 0.15, progress * 26, { n: 14, speed: 90, spread: 0.3, g: 20 }));
  out.push(line([P(f.xw, f.yG), P(f.xw, f.yw)], 'ink', 0.8), dim(P(f.xw + f.rWk + 18, f.yw), P(f.xw + f.rWk + 18, f.yG), -6, ''), txt(f.xw + f.rWk + 30, (f.yw + f.yG) / 2 + 4, 'h', 'start'));
  out.push(
    txt(f.xG - f.rW * 0.45, f.yG - f.rW - 24, `V = ${fmt(g.V, 3)} m/s`),
    lead(P(f.xG - f.rW * 0.5, f.yG + f.rW * 0.6), P(18, f.yG + f.rW + 26), `Grinding wheel Ø${fmt(g.D, 3)} mm`, 'start'),
    lead(P(f.xR + f.rR * 0.6, f.yG - f.rR * 0.6), P(MW - 8, f.yG - f.rR - 30), 'Regulating wheel (rubber bond)', 'end'),
    lead(P(f.xw, f.blade[2].y - 6), P(f.xw + 30, H - 14), 'Work rest blade', 'start'),
    lead(P(f.xw - f.rWk * 0.4, f.yw - f.rWk * 0.5), P(f.xw - 20, f.yw - f.rWk - 48), `Work Ø${fmt(g.Dw, 3)} mm`, 'middle'),
  );
  return out;
}

function throughFeed(x: number, y: number, w: number, h: number, progress: number): Shape[] {
  const yc = y + h / 2 + 8;
  const r = 15;
  const dd = 2.5;
  const xm = x + w / 2;
  const out: Shape[] = [box(x + 16, yc - r - 34, w - 32, 32, 'wheel', edge()), poly([P(x + 16, yc + r + 4), P(x + w - 16, yc + r + 4 - 6), P(x + w - 16, yc + r + 34 - 6), P(x + 16, yc + r + 34)], 'rubber', edge())];
  const pitch = 64;
  const len = 52;
  const pieces: Shape[] = [];
  for (let i = 0; i < 6; i++) {
    const a = x - 40 + mod(i * pitch + progress * 3 * pitch, pitch * 6);
    // diameter drops where the piece has passed the grinding zone
    const cut = clamp(xm - 20, a, a + len);
    if (cut > a) pieces.push(poly([P(a, yc - r - dd), P(cut, yc - r - dd), P(cut, yc + r + dd), P(a, yc + r + dd)], 'work', { stroke: 'edge', w: 0.9, cyl: 'x' }));
    if (a + len > cut) pieces.push(poly([P(cut, yc - r), P(a + len, yc - r), P(a + len, yc + r), P(cut, yc + r)], 'fresh', { stroke: 'edge', w: 0.9, cyl: 'x' }));
  }
  out.push(clipTo(rect(x + 2, y + 18, w - 4, h - 20), pieces), axis(P(x + 6, yc), P(x + w - 6, yc)));
  out.push(vec(P(x + 14, y + h - 12), P(x + 54, y + h - 12), 'velocity'), txt(x + w - 10, y + h - 8, 'regulating wheel tilted 2–5°', 'end', 'note'));
  return inset(x, y, w, h, 'Plan view, through-feed (qualitative)', out);
}

// ───────────────────────────── rotary table, vertical spindle ─────────────────────────────

function blanchardMain(g: GrindValues, progress: number): Shape[] {
  const f = blanchardFrame(g.N, progress);
  const x0 = 200;
  const Rt = 150;
  const rp = 100;
  const yT = 296;
  const hF = 26;
  const al = 12;
  const Rw = 64;
  const rim = 46;
  const xw = x0 + rp + Rw - rim / 2;
  const yF = yT - hF - al * f.face;
  const out: Shape[] = [box(x0 - 60, yT + 20, 120, 40, 'frame', edge()), box(x0 - Rt, yT, 2 * Rt, 20, 'steel', { cyl: 'x', ...edge() })];
  for (let i = 0; i < 12; i++) {
    const a = f.table + (i * TAU) / 12;
    if (Math.sin(a) > 0.05) out.push(line([P(x0 + Rt * Math.cos(a), yT + 3), P(x0 + Rt * Math.cos(a), yT + 17)], 'edge', 1, { op: 0.45 }));
  }
  const parts = f.heights.map((hh, i) => ({ a: f.table + (i * TAU) / BLANCHARD.parts, hh, i })).sort((p, q) => Math.sin(p.a) - Math.sin(q.a));
  const drawPart = (pp: { a: number; hh: number; i: number }) => {
    const xp = x0 + rp * Math.cos(pp.a);
    const top = yT - hF - al * pp.hh;
    return [box(xp - 20, top, 40, yT - top, f.ground[pp.i] ? 'fresh' : 'work', { cyl: 'y', ...edge(0.9) })];
  };
  for (const pp of parts.filter((q) => Math.sin(q.a) <= 0)) out.push(...drawPart(pp));
  // cup wheel in section: abrasive rim on a steel back plate, vertical spindle
  for (const s of [-1, 1]) out.push(box(s < 0 ? xw - Rw : xw + Rw - rim, yF - 34, rim, 34, 'wheel', { stroke: 'edge', w: 1.1, at: P(xw + s * Rw, yF) }));
  out.push(box(xw - Rw - 4, yF - 46, 2 * Rw + 8, 12, 'die', edge()), box(xw - 14, 40, 28, yF - 46 - 40, 'steel', { cyl: 'x', ...edge() }), box(xw - 40, 20, 80, 26, 'frame', edge()));
  out.push(axis(P(xw, 14), P(xw, yF + 10)), axis(P(x0, yT - 70), P(x0, yT + 70)), ...rotArrow(P(xw, 86), 24, -2.6, -0.5));
  for (const pp of parts.filter((q) => Math.sin(q.a) > 0)) out.push(...drawPart(pp));
  if (f.face < 1 && f.face > 0) out.push(...swarf(P(xw - Rw + rim * 0.5, yF), Math.PI - 0.15, progress * 30, { n: 14, speed: 80, spread: 0.4, g: 30 }));
  out.push(...rotArrow(P(x0, yT + 10), 40, 0.4, 2.6));
  out.push(
    txt(xw, 14, `V = ${fmt(g.V, 3)} m/s`, 'middle'),
    lead(P(xw + Rw - rim / 2, yF - 10), P(MW - 6, yT - 12), `Cup wheel Ø${fmt(g.D, 3)} mm, section`, 'end'),
    lead(P(x0 - Rt + 20, yT + 10), P(20, yT + 60), 'Rotary magnetic table', 'start'),
    lead(P(x0 - rp, yT - hF), P(40, yT - 80), 'Parts', 'start'),
    ...(f.face < 1 && f.face > 0 ? [vec(P(xw - 40, yF - 92), P(xw - 40, yF - 62), 'velocity'), txt(xw - 46, yF - 74, 'down-feed', 'end', 'note')] : []),
  );
  return out;
}

function blanchardPlan(x: number, y: number, w: number, h: number, g: GrindValues, progress: number): Shape[] {
  const f = blanchardFrame(g.N, progress);
  const s = 0.52;
  const c = P(x + w / 2 - 30, y + h / 2 + 8);
  const Rt = 150 * s;
  const rp = 100 * s;
  const Rw = 64 * s;
  const rim = 46 * s;
  const cw = P(c.x + rp + Rw - rim / 2, c.y);
  const out: Shape[] = [circ(c, Rt, 'steel', edge())];
  for (let i = 0; i < 24; i++) {
    const a = f.table + (i * TAU) / 24;
    out.push(line([P(c.x + Rt * 0.2 * Math.cos(a), c.y + Rt * 0.2 * Math.sin(a)), P(c.x + Rt * 0.96 * Math.cos(a), c.y + Rt * 0.96 * Math.sin(a))], 'brass', 0.8, { op: 0.5 }));
  }
  f.heights.forEach((_, i) => {
    const a = f.table + (i * TAU) / BLANCHARD.parts;
    const pc = P(c.x + rp * Math.cos(a), c.y + rp * Math.sin(a));
    out.push(circ(pc, 20 * s, f.ground[i] ? 'fresh' : 'work', edge(0.9)));
    if (f.ground[i]) out.push(clipTo(arcPts(pc.x, pc.y, 20 * s, 0, TAU, 24), [0, 1, 2, 3].map((k) => line(arcPts(cw.x, cw.y, Rw - rim * 0.2 - k * rim * 0.2, Math.PI * 0.8, Math.PI * 1.2, 16).map((q) => P(q.x, q.y)), 'shade', 0.6, { op: 0.8 }))));
  });
  out.push(poly(arcPts(cw.x, cw.y, Rw, 0, TAU, 64), 'wheel', { holes: [arcPts(cw.x, cw.y, Rw - rim, 0, TAU, 64)], stroke: 'edge', w: 1, op: 0.55, rot: f.wheelDeg }));
  out.push(axis(P(c.x - Rt - 8, c.y), P(cw.x + Rw + 8, c.y)), ...rotArrow(c, Rt + 8, -2.2, -1.2), ...rotArrow(cw, Rw + 6, -1.6, -0.4));
  out.push(txt(x + w - 10, y + h - 10, `${BLANCHARD.parts} parts per load`, 'end', 'note'));
  return inset(x, y, w, h, 'Plan view, parts pass under the rim', out);
}

function heightPanel(x: number, y: number, w: number, h: number, g: GrindValues, progress: number): Shape[] {
  const gx = x + 16;
  const gw = w - 32;
  const gy = y + h - 18;
  const gh = h - 42;
  const face = (u: number) => blanchardFrame(g.N, u).face;
  const us = Array.from({ length: 41 }, (_, i) => i / 40);
  const pt = (u: number) => P(gx + gw * u, gy - gh * face(u));
  return inset(x, y, w, h, 'Wheel face above the final size', [
    line([P(gx, gy - gh), P(gx, gy), P(gx + gw, gy)], 'ink', 1),
    line(us.map(pt), 'velocity', 1.7),
    line([P(gx + gw * BLANCHARD.sparkOut, gy), P(gx + gw * BLANCHARD.sparkOut, gy - gh)], 'muted', 0.8, { dash: '3 3' }),
    txt(gx + gw * BLANCHARD.sparkOut + 4, gy - gh + 10, 'spark-out', 'start', 'note'),
    circ(pt(progress), 3.6, 'force'),
  ]);
}

// ───────────────────────────── wheel marking ─────────────────────────────

export interface WheelCode {
  abr: string;
  grit: number;
  grade: string;
  /** Structure number, or the concentration of a diamond or cBN wheel (`sup`). */
  struct: number;
  conc: number;
  sup: boolean;
  bond: string;
  /** Mean grain size (mm), grains in % of the volume. */
  dg: number;
  Vg: number;
}

export const codeText = (c: WheelCode): string => `${c.abr}${c.grit}-${c.grade}${c.sup ? c.conc : c.struct}${c.bond}`;

const ABR: Record<string, [string, Fill]> = { A: ['Aluminium oxide Al₂O₃', '#9a5b3c'], C: ['Silicon carbide SiC', '#3d5c52'], D: ['Diamond', '#cfe3ec'], B: ['Cubic boron nitride', '#5a4632'] };
const BOND: Record<string, string> = { V: 'vitrified', B: 'resinoid', R: 'rubber', M: 'metal', E: 'shellac' };
/** Only the vitrified bond leaves open pores; the others fill the space between the grains. */
const DENSE: Record<string, Fill> = { B: '#c39a5b', R: '#77726c', M: '#b9ab74', E: '#cf8d47' };
const GRADE: Record<string, [string, number]> = { E: ['very soft', 0.25], J: ['medium', 0.5], N: ['medium-hard', 0.7], T: ['hard', 0.95] };

function codeMain(c: WheelCode, progress: number): { shapes: Shape[]; stage: number } {
  const stage = Math.min(4, Math.floor(clamp(progress, 0, 0.9999) * 5));
  const fields = [c.abr, `${c.grit}`, c.grade, c.sup ? `${c.conc}` : `${c.struct}`, c.bond];
  const names = ['Abrasive', 'Grit size', 'Grade', c.sup ? 'Concentration' : 'Structure', 'Bond'];
  const { dg, Vg } = c;
  const dense = DENSE[c.bond];
  const notes = [
    `${c.abr}: ${ABR[c.abr]?.[0] ?? c.abr}, the cutting grains`,
    `${c.grit}: mesh number, grain size ≈ 15.2/${c.grit} = ${fmt(dg, 2)} mm`,
    `${c.grade}: ${GRADE[c.grade]?.[0] ?? ''} grade, strength of the bond posts`,
    c.sup ? `${c.conc}: diamond/cBN content, 100 ≈ 25 % by volume` : `${c.struct}: grain spacing, grains ≈ 2(32 − S) = ${fmt(Vg, 2)} % by volume`,
    `${c.bond}: ${BOND[c.bond] ?? ''} bond holds the grains`,
  ];
  const out: Shape[] = [];
  // wheel face with the marking label
  const cw = P(118, 236);
  const R = 94;
  out.push(...wheel(cw, R, progress * 90, { grains: true }), txt(cw.x, cw.y + R + 30, 'Straight wheel, marking on the blotter', 'middle', 'note'));
  // code
  const x0 = 20;
  const y0 = 30;
  const bw = 40;
  fields.forEach((t, i) => {
    const x = x0 + i * (bw + 8);
    out.push(panel([box(x, y0, bw, 28, i === stage ? 'accent' : 'var(--panel)', { stroke: 'edge', w: 1, op: i === stage ? 0.18 : 1 }), txt(x + bw / 2, y0 + 18, t, 'middle', 'title'), txt(x + bw / 2, y0 + 42, names[i], 'middle', i === stage ? 'title' : 'note')]));
  });
  out.push(panel([txt(x0, y0 + 66, notes[stage], 'start')]));
  // microstructure, to scale
  const mx = 250;
  const my = 128;
  const mw = W - mx - 12;
  const mh = 188;
  const gpx = clamp(26, 14, 40);
  const k = gpx / dg;
  const pitch = gpx * Math.sqrt((0.62 * 100) / Vg);
  const centres = scatter(mx + 4, my + 4, mw - 8, mh - 8, pitch, 7);
  const gcol: Fill = ABR[c.abr]?.[1] ?? '#9a5b3c';
  const bondW = (GRADE[c.grade]?.[1] ?? 0.5) * gpx * 0.42;
  // how far the picture has turned to the bond: its posts in full colour, the grains pale
  const turned = (at: number) => clamp((progress - at) / 0.025, 0, 1);
  const pale = turned(0.4) * (1 - turned(0.6)) + turned(0.8);
  const micro: Shape[] = [box(mx, my, mw, mh, 'bg', { op: 0.9 })];
  if (dense) micro.push(box(mx, my, mw, mh, dense, { op: 0.55 + 0.45 * pale }), ...Array.from({ length: 9 }, (_, i) => circ(P(mx + mw * hash(i, 11), my + mh * hash(i, 12)), 2 + 2.5 * hash(i, 13), 'bg', { stroke: 'edge', w: 0.5 })));
  else {
    centres.forEach((p, i) => {
      for (let j = i + 1; j < centres.length; j++) {
        const q = centres[j];
        const L = Math.hypot(q.x - p.x, q.y - p.y);
        if (L > pitch * 1.25) continue;
        const post = (stroke: Fill, op: number) => op > 0 && micro.push(line([p, q], stroke, Math.max(1.2, bondW), { op, cap: 'round' }));
        post('muted', 0.55 * (1 - pale));
        post('brass', 0.95 * pale);
      }
    });
  }
  centres.forEach((p, i) => {
    const g = grain(p, gpx / 2, i, hash(i, 2) * 3);
    if (pale > 0) micro.push(poly(g, 'bg'));
    micro.push(poly(g, gcol, { stroke: stage === 0 ? 'accent' : 'edge', w: stage === 0 ? 1.8 : 0.9, op: 1 - 0.5 * pale }));
  });
  if (stage === 3) micro.push(...centres.slice(0, 40).filter((_, i) => i % 3 === 1).map((p) => circ(P(p.x + pitch / 2, p.y + pitch * 0.35), pitch * 0.18, 'none', { stroke: 'velocity', w: 1.2, dash: '3 2' })));
  // the grain that is measured or pulled lies near the middle of the picture
  const off = (q: Pt) => Math.hypot(q.x - mx - mw * 0.45, q.y - my - mh * 0.45);
  const c0 = centres.reduce((b, q) => (off(q) < off(b) ? q : b));
  if (stage === 1) micro.push(dim(P(c0.x - gpx / 2, c0.y + gpx * 0.8), P(c0.x + gpx / 2, c0.y + gpx * 0.8), -6, `${fmt(dg, 2)} mm`));
  if (stage === 2) micro.push(vec(P(c0.x - 34, c0.y - 18), P(c0.x - gpx / 2, c0.y - 4), 'force', 'F', 1.8));
  out.push(clipTo(rect(mx, my, mw, mh), micro), box(mx, my, mw, mh, 'none', edge(1)), txt(mx, my - 8, dense ? 'Section through the wheel: grains in a dense bond with few pores' : 'Section through the wheel: grains, bond posts and pores', 'start', 'note'));
  out.push(box(mx + mw - 96, my + mh - 27, 94, 25, 'bg', { op: 0.88 }), ...scaleBar(mx + mw - 10, my + mh - 9, k, 76));
  // volume make-up
  const yb = my + mh + 14;
  let xb = mx;
  for (const [n, v, col] of [['grains', Vg, gcol], ['bond and pores', 100 - Vg, dense ?? 'brass']] as [string, number, Fill][]) {
    const ww = (mw * v) / 100;
    out.push(box(xb, yb, ww, 12, col, edge(0.8)), txt(xb + ww / 2, yb + 26, `${n} ${fmt(v, 2)} %`, 'middle', 'note'));
    xb += ww;
  }
  return { shapes: out, stage };
}

// ───────────────────────────── all variants ─────────────────────────────

const TITLES: Record<string, string> = {
  surface_traverse: 'Front view, horizontal-spindle traverse grinding',
  surface_plunge: 'Section through the groove, plunge surface grinding',
  creep_feed: 'Section through the slot, creep-feed grinding',
  blanchard: 'Elevation, vertical-spindle rotary-table grinding',
  cyl_external: 'End view, external cylindrical grinding',
  cyl_internal: 'End view, internal (bore) grinding',
  centerless: 'End view, centreless grinding',
};

export function grindHud(g: GrindValues, extra: [string, string][] = []): [string, string][] {
  return [
    ['Speed ratio V / v_w', `${fmt((g.V * 60) / g.vw, 3)} (wheel drawn in slow motion)`],
    // a cup wheel stands flat on the parts: no contact arc
    ...(g.mode === 'blanchard' ? [] : [['Chip t, contact l', `${um(g.t)}, ${mm(g.l)}`] as [string, string]]),
    ['MRR, power', `${fmt(g.MRR, 3)} mm³/s, ${fmtScaled(scalePower(g.P), 3)}`],
    ['Tangential force F_c', fmtScaled(scaleForce(g.Fc), 3)],
    ...extra,
  ];
}

export function abrasiveDrawing(g: GrindValues, code: WheelCode, progress: number): GrindDrawing {
  const main = (shapes: Shape[]) => clipTo(rect(0, 0, MW, H), shapes);
  if (g.mode === 'wheel_code') {
    const c = codeMain(code, progress);
    return {
      H,
      shapes: c.shapes,
      view: `Wheel marking ${codeText(code)}`,
      scale: 'Microstructure to scale',
      phase: ['abrasive', 'grit', 'grade', code.sup ? 'concentration' : 'structure', 'bond'][c.stage],
      stages: [['Abrasive', 0.2], ['Grit', 0.4], ['Grade', 0.6], [code.sup ? 'Conc.' : 'Structure', 0.8], ['Bond', 1]],
      hud: [],
    };
  }
  if (g.mode === 'blanchard') {
    const f = blanchardFrame(g.N, progress);
    return {
      H,
      shapes: [main(blanchardMain(g, progress)), ...blanchardPlan(PX, 10, PW, 226, g, progress), ...heightPanel(PX, 246, PW, 116, g, progress)],
      view: TITLES.blanchard,
      scale: 'Schematic, stock allowance enlarged',
      phase: f.face >= 1 ? 'approach' : f.face > 0 ? 'down-feed while the table turns' : 'spark-out at size',
      stages: [['Approach', BLANCHARD.approach], ['Grinding with continuous down-feed', BLANCHARD.sparkOut], ['Spark-out', 1]],
      hud: grindHud(g, [['Table turns', `${fmt(f.table / TAU, 2)} of ${BLANCHARD.revs}`]]),
    };
  }
  if (g.mode === 'cyl_external' || g.mode === 'cyl_internal' || g.mode === 'centerless') {
    const ext = g.mode === 'cyl_external';
    const cl = g.mode === 'centerless';
    const f = ext ? cylExternalFrame(g.D, g.Dw, g.N, progress, g.vw) : null;
    const c = cl ? centerlessFrame(g.D, g.N, progress, g.Dw) : null;
    const second = ext ? externalPlan(PX, 186, PW, 176, g, progress) : cl ? throughFeed(PX, 186, PW, 176, progress) : internalSection(PX, 186, PW, 176, g, progress);
    const ratio = ext ? f?.trueRatio : cl ? c?.trueRatio : true;
    return {
      H,
      shapes: [main(ext ? externalMain(g, progress) : cl ? centerlessMain(g, progress) : internalMain(g, progress)), ...chipPanel(PX, 10, PW, 166, g, progress, !cl), ...second],
      view: TITLES[g.mode],
      scale: ratio ? (cl ? 'Wheel and work to scale, regulating wheel smaller' : 'Wheel and work diameters to scale') : c && c.rWk < (g.Dw / 2) * c.k ? 'Work drawn smaller than scale' : 'Small work enlarged',
      phase: cl ? 'regulating wheel turns the work, grinding wheel cuts' : 'grinding',
      stages: [[cl ? 'Through-feed grinding' : ext ? 'Traverse along the work' : 'Wheel oscillates in the bore', 1]],
      hud: grindHud(g, [['Equivalent diameter D_e', mm(g.De)]]),
    };
  }
  const kind = g.mode === 'surface_traverse' ? 'traverse' : g.mode === 'surface_plunge' ? 'plunge' : 'single';
  const f = kind === 'single' ? grindFrame(g.D, g.d, g.N, progress, true) : tableFrame(kind, g.D, g.d, g.N, progress);
  const second = kind === 'traverse' ? planTracks(PX, 186, PW, 176, f) : grooveSection(PX, 186, PW, 176, f, g, kind === 'single');
  const stages: [string, number][] =
    kind === 'single'
      ? [['One slow, deep pass', 1]]
      : Array.from({ length: f.strokes }, (_, i): [string, number] => [`Stroke ${i + 1}${i % 2 === 0 ? ' →' : ' ←'}`, (i + 1) / f.strokes]);
  return {
    H,
    shapes: [main(tableMain(f, g, kind, progress)), ...chipPanel(PX, 10, PW, 166, g, progress, f.dir > 0), ...second, ...scaleBar(96, 26, f.k, 70)],
    view: TITLES[g.mode],
    scale: `Wheel to scale, depth of cut ×${fmt(f.enlarge, 2)}`,
    phase: f.dwell ? (kind === 'plunge' ? 'reversal: wheel feeds down by d' : 'reversal: cross-feed') : f.dir > 0 ? 'up-grinding stroke' : 'down-grinding stroke',
    stages,
    hud: grindHud(g, [
      kind === 'single' && (g.d < 1 || g.vw > 1)
        ? ['Creep feed check', `typical d = 1–6 mm at v_w = 0.1–1 m/min; these inputs (d = ${fmt(g.d, 3)} mm, v_w = ${fmt(g.vw, 3)} m/min) are surface-grinding values`]
        : ['Pass', f.dir > 0 ? 'up-grinding: wheel and work move opposite' : 'down-grinding: wheel and work move together'],
    ]),
  };
}
