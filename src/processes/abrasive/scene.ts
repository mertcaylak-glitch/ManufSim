/**
 * Kinematics of the grinding views (pure, no React). Wheel and work keep their true diameter ratio where the view
 * allows it; the depth of cut is far too small to see and is drawn enlarged with the factor reported by the frame.
 * Every rotating body turns at its own surface speed: the wheel turns much slower than in reality (slow motion), the
 * ratio V / v_w is reported in the data strip.
 */
import type { Pt } from '../../core/geometry2d';
import { clamp, lerp } from '../../core/numeric';
import type { FrameProbe, Values } from '../../core/types';
import { num, str } from '../../core/values';

export type GrindMode = 'surface_traverse' | 'surface_plunge' | 'blanchard' | 'cyl_external' | 'cyl_internal' | 'centerless' | 'creep_feed' | 'wheel_code';

/** Main view and side panels of the sheet. */
export const SHEET = { W: 760, H: 372, main: 484, px: 496, pw: 252 };

// ───────────────────────────── solved values ─────────────────────────────

export interface GrindValues {
  mode: GrindMode;
  D: number;
  Dw: number;
  d: number;
  w: number;
  /** Work speed m/min, wheel speed rpm. */
  vw: number;
  N: number;
  C: number;
  r: number;
  u: number;
  /** Wheel surface speed m/s, equivalent diameter mm, contact length mm, undeformed chip thickness mm. */
  V: number;
  De: number;
  l: number;
  t: number;
  /** mm³/s, W, N. */
  MRR: number;
  P: number;
  Fc: number;
}

/** The grinding relations (same as compute()). */
export function grindValues(v: Values): GrindValues {
  const mode = str(v, 'mode') as GrindMode;
  const D = num(v, 'Dwheel');
  const Dw = num(v, str(v, 'mode') === 'cyl_internal' ? 'Dbore' : 'Dwork');
  const d = num(v, 'dGrind');
  const w = num(v, 'wGrind');
  const vw = num(v, 'vWork');
  const N = num(v, 'Nwheel');
  const C = num(v, 'Cgrain');
  const r = num(v, 'rChip');
  const u = num(v, 'uGrind');
  const De = mode === 'cyl_external' || mode === 'centerless' ? (D * Dw) / (D + Dw) : mode === 'cyl_internal' ? (D * Dw) / (Dw - D) : D;
  const V = (Math.PI * (D / 1000) * N) / 60;
  const t = Math.sqrt(((4 * vw * 1000) / (Math.PI * D * N * C * r)) * Math.sqrt(d / De));
  const MRR = (d * w * vw * 1000) / 60;
  const P = u * MRR;
  return { mode, D, Dw, d, w, vw, N, C, r, u, V, De, l: Math.sqrt(De * d), t, MRR, P, Fc: P / V };
}

/** Wheel turns over the run (slow motion), rising with the spindle speed. */
export const wheelTurns = (N: number) => 10 * clamp(N / 3000, 0.4, 2);

// ───────────────────────────── table grinding (horizontal spindle) ─────────────────────────────

export interface TableFrame {
  /** Wheel centre, radius, half-length of the contact arc (px). */
  xWheel: number;
  yCenter: number;
  rW: number;
  a: number;
  /** px per mm and the enlargement of the depth of cut. */
  k: number;
  enlarge: number;
  /** Left end and length of the work, top of the work, level of the current pass before and after the wheel. */
  xWork: number;
  wWork: number;
  yTop: number;
  yUncut: number;
  yGround: number;
  /** Profile of the current pass (left to right). */
  surface: Pt[];
  /** +1: table moves +x (up-grinding with a clockwise wheel), −1: −x (down-grinding). */
  dir: 1 | -1;
  stroke: number;
  strokes: number;
  /** Share of the current stroke done, and whether the table is reversing (cross-feed or down-feed now). */
  u: number;
  dwell: boolean;
  /** Share of the cross-feed (traverse) or down-feed done during the reversal, 0..1. */
  cross: number;
  contact: boolean;
  angle: number;
  sparkFrom: Pt;
  sparkDir: number;
  groundFrom: number;
}

const TRAVEL = 0.84;

/**
 * Reciprocating table under a clockwise wheel. traverse: the same depth on parallel tracks (cross-feed at every
 * reversal); plunge: one track, the wheel feeds down by d at every reversal; single: one pass (creep feed).
 */
export function tableFrame(kind: 'traverse' | 'plunge' | 'single', Dwheel: number, dGrind: number, Nwheel: number, progress: number, deep = false): TableFrame {
  const p = clamp(progress, 0, 1);
  const xWheel = 236;
  const rW = clamp(46 + Math.sqrt(Dwheel) * 2.8, 60, 96);
  const k = rW / (Dwheel / 2);
  const dTrue = dGrind * k;
  const dStep = deep ? clamp(dTrue, 14, 40) : clamp(dTrue, 5, 12);
  const strokes = kind === 'traverse' ? 3 : kind === 'plunge' ? 4 : 1;
  const yTop = 246;
  const wWork = 210;
  const a = Math.sqrt(Math.max(1, 2 * rW * dStep - dStep * dStep));
  const left = xWheel - a - 10 - wWork;
  const right = xWheel + a + 10;
  const q = Math.min(strokes - 1e-9, p * strokes);
  const stroke = Math.floor(q);
  const s = q - stroke;
  const dwell = kind !== 'single' && s > TRAVEL && stroke < strokes - 1;
  const u = kind === 'single' ? s : clamp(s / TRAVEL, 0, 1);
  const dir: 1 | -1 = stroke % 2 === 0 ? 1 : -1;
  const xWork = dir > 0 ? lerp(left, right, u) : lerp(right, left, u);
  // plunge: the wheel goes down by one depth of cut during each reversal
  const level = kind === 'plunge' ? stroke + (dwell ? (s - TRAVEL) / (1 - TRAVEL) : 0) : 0;
  const yUncut = yTop + (kind === 'plunge' ? stroke : 0) * dStep;
  const yGround = yUncut + dStep;
  const yCenter = yTop + dStep * (1 + level) - rW;
  const xEnd = xWork + wWork;
  const surface: Pt[] = [];
  const done = dwell || (kind !== 'single' && s > TRAVEL);
  for (let i = 0; i <= 120; i++) {
    const x = lerp(xWork, xEnd, i / 120);
    let y = yUncut;
    const passed = dir > 0 ? x >= xWheel : x <= xWheel;
    if (done || passed) y = yGround;
    else if (Math.abs(x - xWheel) < a) y = Math.max(yUncut, yCenter + dStep * level + Math.sqrt(Math.max(0, rW * rW - (x - xWheel) ** 2)) - dStep * level);
    surface.push({ x, y: Math.min(y, yGround) });
  }
  const contact = !done && xWork < xWheel + a && xEnd > xWheel - a;
  return {
    xWheel,
    yCenter,
    rW,
    a,
    k,
    enlarge: dStep / dTrue,
    xWork,
    wWork,
    yTop,
    yUncut,
    yGround,
    surface,
    dir,
    stroke,
    strokes,
    u,
    dwell,
    cross: dwell ? (s - TRAVEL) / (1 - TRAVEL) : 0,
    contact,
    angle: p * wheelTurns(Nwheel) * 360,
    // chips leave where a grain leaves the work: top of the arc (up-grinding) or bottom (down-grinding)
    sparkFrom: dir > 0 ? { x: xWheel - a, y: yUncut - 1 } : { x: xWheel, y: yGround - 1 },
    sparkDir: dir > 0 ? Math.PI + Math.atan2(a, rW) * 0.9 : Math.PI + 0.05,
    groundFrom: clamp(xWheel, xWork, xEnd),
  };
}

/** One pass under the wheel (creep feed, or the first stroke of surface grinding). The table only moves forward. */
export function grindFrame(Dwheel: number, dGrind: number, Nwheel: number, progress: number, deep = false): TableFrame {
  return tableFrame('single', Dwheel, dGrind, Nwheel, progress, deep);
}

// ───────────────────────────── rotary table, vertical spindle ─────────────────────────────

export interface BlanchardFrame {
  /** Table angle (rad), wheel angle (deg), wheel face level above the table (0..1 of the stock), part heights 0..1. */
  table: number;
  wheelDeg: number;
  face: number;
  heights: number[];
  ground: boolean[];
  /** Stock left, in units of the starting allowance. */
  n: number;
}

export const BLANCHARD = { parts: 8, revs: 4, approach: 0.06, sparkOut: 0.7 };

export function blanchardFrame(Nwheel: number, progress: number): BlanchardFrame {
  const p = clamp(progress, 0, 1);
  const { parts, revs, approach, sparkOut } = BLANCHARD;
  const table = p * revs * Math.PI * 2;
  // continuous down-feed between approach and spark-out, then the wheel dwells at size
  const face = (q: number) => 1 - clamp((q - approach) / (sparkOut - approach), 0, 1);
  const heights: number[] = [];
  const ground: boolean[] = [];
  for (let i = 0; i < parts; i++) {
    const th = table + (i * Math.PI * 2) / parts;
    // the wheel rim crosses the part circle at the table angle 0 (to the right of the table centre)
    const since = ((th % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    const tLast = table - since;
    const qLast = tLast / (revs * Math.PI * 2);
    const h = qLast >= approach ? face(qLast) : 1;
    heights.push(Math.max(face(p), Math.min(1, h)));
    ground.push(qLast >= approach);
  }
  return { table, wheelDeg: p * wheelTurns(Nwheel) * 360, face: face(p), heights, ground, n: face(p) };
}

// ───────────────────────────── cylindrical ─────────────────────────────

export interface CylFrame {
  k: number;
  rW: number;
  rWk: number;
  xW: number;
  xWk: number;
  yC: number;
  angleW: number;
  angleWk: number;
  contactX: number;
  /** Wheel diameters drawn at their true ratio? */
  trueRatio: boolean;
}

/** External cylindrical: wheel (left, clockwise) and work (right, clockwise) at the true diameter ratio. */
export function cylExternalFrame(Dwheel: number, Dwork: number, Nwheel: number, progress: number, vWork = 15): CylFrame {
  const k = Math.min(96 / (Dwheel / 2), 66 / (Dwork / 2));
  const rW = (Dwheel / 2) * k;
  const rWk = Math.max(10, (Dwork / 2) * k);
  const xW = 40 + rW;
  const yC = 196;
  const turns = progress * wheelTurns(Nwheel);
  const V = Math.PI * Dwheel * Nwheel; // mm/min
  // work surface speed v_w, drawn with the same slow-motion factor as the wheel
  const sW = turns * 2 * Math.PI * rW;
  const sWk = (sW * vWork * 1000) / V;
  return { k, rW, rWk, xW, xWk: xW + rW + rWk, yC, angleW: turns * 360, angleWk: ((sWk / rWk) * 180) / Math.PI, contactX: xW + rW, trueRatio: rWk === (Dwork / 2) * k };
}

/** Internal: small wheel (clockwise) on the right wall of the bore, the work turns the other way. */
export function cylInternalFrame(Dwheel: number, Dwork: number, Nwheel: number, progress: number, vWork = 15) {
  const rBore = clamp(60 + Math.sqrt(Dwork) * 2.2, 70, 110);
  const k = rBore / (Dwork / 2);
  const rW = Math.max(8, Math.min(rBore - 6, (Dwheel / 2) * k));
  const xBore = 222;
  const yC = 196;
  const xW = xBore + (rBore - rW);
  const turns = progress * wheelTurns(Nwheel);
  const sW = turns * 2 * Math.PI * rW;
  const sWk = (sW * vWork * 1000) / (Math.PI * Dwheel * Nwheel);
  return { k, rBore, rW, xBore, xW, yC, angleW: turns * 360, angleBore: -((sWk / rBore) * 180) / Math.PI, contactX: xBore + rBore };
}

/**
 * Centreless: grinding wheel (left) and regulating wheel (right) turn the same way, the work centre sits above the
 * line of the wheel centres on the work rest blade; the regulating wheel drives the work without slip.
 */
export function centerlessFrame(Dwheel: number, Nwheel: number, progress: number, Dwork = 80) {
  const rW = clamp(50 + Math.sqrt(Dwheel) * 2.6, 70, 98);
  const k = rW / (Dwheel / 2);
  const rWk = clamp((Dwork / 2) * k, 14, 46);
  const rR = rW * 0.72;
  const yG = 196;
  const h = rWk * 0.42; // work centre above the centre line
  const xw = 40 + rW + rW + rWk - 6;
  const yw = yG - h;
  const xG = xw - Math.sqrt((rW + rWk) ** 2 - h ** 2);
  const xR = xw + Math.sqrt((rR + rWk) ** 2 - h ** 2);
  const turns = progress * wheelTurns(Nwheel);
  const angleG = turns * 360;
  // the regulating wheel turns 20–40 times slower than the grinding wheel
  const angleR = angleG * 0.04 * (rW / rR) * 6;
  const angleW = -(angleR * rR) / rWk;
  const m = -0.32;
  const c = yw + rWk * Math.sqrt(1 + m * m);
  const bw = rWk * 0.55;
  const blade: Pt[] = [
    { x: xw - bw, y: c - bw * m },
    { x: xw + bw, y: c + bw * m },
    { x: xw + bw, y: yG + rR + 30 },
    { x: xw - bw, y: yG + rR + 30 },
  ];
  const contactG = { x: xG + ((xw - xG) * rW) / (rW + rWk), y: yG + ((yw - yG) * rW) / (rW + rWk) };
  const contactR = { x: xR + ((xw - xR) * rR) / (rR + rWk), y: yG + ((yw - yG) * rR) / (rR + rWk) };
  return { k, rW, rWk, rR, xw, yw, xG, yG, xR, angleG, angleR, angleW, blade, contactG, contactR, trueRatio: rWk === (Dwork / 2) * k };
}

// ───────────────────────────── physics probe ─────────────────────────────

const gapC = (a: Pt, ra: number, b: Pt, rb: number, inside = false) => (inside ? Math.abs(ra - rb) - Math.hypot(a.x - b.x, a.y - b.y) : Math.hypot(a.x - b.x, a.y - b.y) - ra - rb);

export function grindProbe(v: Values, progress: number): FrameProbe {
  const g = grindValues(v);
  if (g.mode === 'surface_traverse' || g.mode === 'surface_plunge' || g.mode === 'creep_feed') {
    const f = g.mode === 'creep_feed' ? grindFrame(g.D, g.d, g.N, progress, true) : tableFrame(g.mode === 'surface_traverse' ? 'traverse' : 'plunge', g.D, g.d, g.N, progress);
    return { gaps: f.contact ? { 'wheel on the ground surface': f.yCenter + f.rW - f.yGround } : {}, rigid: { wheel: f.rW, work: f.wWork } };
  }
  if (g.mode === 'cyl_external') {
    const f = cylExternalFrame(g.D, g.Dw, g.N, progress, g.vw);
    return { gaps: { 'wheel on the work': gapC({ x: f.xW, y: f.yC }, f.rW, { x: f.xWk, y: f.yC }, f.rWk) }, rigid: { wheel: f.rW, work: f.rWk } };
  }
  if (g.mode === 'cyl_internal') {
    const f = cylInternalFrame(g.D, g.Dw, g.N, progress, g.vw);
    return { gaps: { 'wheel on the bore': gapC({ x: f.xW, y: f.yC }, f.rW, { x: f.xBore, y: f.yC }, f.rBore, true) }, rigid: { wheel: f.rW, bore: f.rBore } };
  }
  if (g.mode === 'centerless') {
    const f = centerlessFrame(g.D, g.N, progress, g.Dw);
    const w = { x: f.xw, y: f.yw };
    return { gaps: { 'grinding wheel': gapC({ x: f.xG, y: f.yG }, f.rW, w, f.rWk), 'regulating wheel': gapC({ x: f.xR, y: f.yG }, f.rR, w, f.rWk) }, rigid: { work: f.rWk } };
  }
  return {};
}
