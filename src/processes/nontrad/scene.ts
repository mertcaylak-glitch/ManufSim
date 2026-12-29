/**
 * Motion of the non-traditional machining views (pure, no React). The removal processes follow the removal rates
 * of compute(): progress runs through the machining time t = V / MRR (or d / r_e, L / v), so the drawn cavity, kerf or
 * pocket grows at the solved rate. Gaps that are far too small to see (spark gap, ECM gap, ultrasonic amplitude) are
 * drawn enlarged and the frame says by how much.
 */
import { EASE } from '../../core/kinematics';
import { clamp } from '../../core/numeric';
import type { FrameProbe, Values } from '../../core/types';
import { num, str } from '../../core/values';
import type { Material } from '../../materials/materials';

export type NtMode = 'edm' | 'wire_edm' | 'ecm' | 'ecg' | 'cm' | 'wjm' | 'usm' | 'lbm' | 'ebm' | 'awjm' | 'ajm';
export type NonTradQualMode = 'usm' | 'lbm' | 'ebm' | 'awjm' | 'ajm';

/** Sheet: main view on the left, two panels on the right. */
export const SHEET = { W: 760, H: 372, main: 484, px: 496, pw: 252 };

// ───────────────────────────── solved values ─────────────────────────────

export interface NtValues {
  mode: NtMode;
  /** Current A, volume mm³, melting point °C, ECM constant, removal rate mm³/min, machining time min. */
  I: number;
  V: number;
  Tm: number;
  C: number;
  MRR: number;
  t: number;
  /** Chemical machining: depth mm, etch rate mm/min, etch factor, undercut mm. */
  d: number;
  re: number;
  Ef: number;
  u: number;
  /** Water jet: pressure MPa, velocity coefficient, cut length mm, traverse m/min, jet velocity m/s. */
  p: number;
  cv: number;
  L: number;
  vf: number;
  vj: number;
  /** Wire EDM: feed rate mm/min, thickness of the work, wire diameter, spark gap, kerf (mm); L is the contour, V the removed volume. */
  Vf: number;
  h: number;
  dw: number;
  s: number;
  b: number;
}

/** The removal relations (identical to compute()). */
export function ntValues(v: Values, m: Material): NtValues {
  const mode = str(v, 'mode') as NtMode;
  const I = num(v, 'Icur');
  const C = num(v, 'C_ecm');
  const wire = mode === 'wire_edm';
  const [Vf, h, dw, s] = [num(v, 'vWire'), num(v, 'hWire'), num(v, 'dWire'), num(v, 'sWire')];
  const b = dw + 2 * s;
  const L = num(v, wire ? 'LWire' : 'LcutWjm');
  const V = wire ? L * h * b : num(v, 'Vcavity');
  const MRR = wire ? Vf * h * b : mode === 'edm' ? 4e4 * I * Math.pow(m.Tm, -1.23) : C * I;
  const d = num(v, 'dEtch');
  const re = num(v, 'rEtch');
  const Ef = num(v, 'etchFactor');
  const p = num(v, 'pJet');
  const cv = num(v, 'cvJet');
  const vf = num(v, 'vFeedWjm');
  const t = mode === 'cm' ? d / re : mode === 'wjm' ? L / (vf * 1000) : V / MRR;
  return { mode, I, V, Tm: m.Tm, C, MRR, t, d, re, Ef, u: Ef * d, p, cv, L, vf, vj: cv * Math.sqrt((2 * p * 1e6) / 1000), Vf, h, dw, s, b };
}

// ───────────────────────────── shared timeline ─────────────────────────────

/** Approach, machining, retract. `u` is the share of the machining time done. */
export const RUN = { a: 0.07, r: 0.93 };
export function runPhase(progress: number): { u: number; phase: 'approach' | 'machining' | 'retract'; w: number } {
  const p = clamp(progress, 0, 1);
  const u = clamp((p - RUN.a) / (RUN.r - RUN.a), 0, 1);
  if (p < RUN.a) return { u, phase: 'approach', w: p / RUN.a };
  if (p > RUN.r) return { u, phase: 'retract', w: (p - RUN.r) / (1 - RUN.r) };
  return { u, phase: 'machining', w: 0 };
}

// ───────────────────────────── die sinking (EDM, ECM) ─────────────────────────────

export const SINK = { xc: 236, top: 206, bpx: 132 };

export interface SinkFrame {
  /** Cavity b × b × h (mm), px per mm, drawn electrode width (px). */
  b: number;
  h: number;
  k: number;
  bpx: number;
  /** Drawn gap (px) and its enlargement over the real gap. */
  gap: number;
  top: number;
  /** Cavity floor, electrode face (y, px), current depth (px). */
  floor: number;
  face: number;
  depth: number;
  u: number;
  phase: 'approach' | 'machining' | 'retract';
  /** Volume removed so far (mm³) and the time (min). */
  removed: number;
  time: number;
}

/**
 * Electrode sinking into a square cavity b × b of depth h = b/2 (b = ∛(2V)), drawn to scale. The servo holds the
 * face one gap above the floor while the floor recedes at MRR / b²; the electrode lifts out at the end.
 */
export function sinkFrame(V: number, tMin: number, progress: number, gapPx: number): SinkFrame {
  const b = Math.cbrt(2 * V);
  const h = b / 2;
  const k = SINK.bpx / b;
  const r = runPhase(progress);
  const depth = r.u * h * k;
  const floor = SINK.top + depth;
  let face = floor - gapPx;
  if (r.phase === 'approach') face = SINK.top - gapPx - 34 * (1 - EASE.inOut(r.w));
  if (r.phase === 'retract') face = floor - gapPx - (depth + 40) * EASE.inOut(r.w);
  return { b, h, k, bpx: SINK.bpx, gap: gapPx, top: SINK.top, floor, face, depth, u: r.u, phase: r.phase, removed: V * r.u, time: tMin * r.u };
}

// ───────────────────────────── travelling wire ─────────────────────────────

export const WIRE = { xw: 196, plate: 262, start: 24, end: 50, dw: 5 };

/** The table carries the plate to the left under the fixed wire; the kerf grows with the removed volume. */
export function wireFrame(progress: number) {
  const r = runPhase(progress);
  const span = WIRE.plate - WIRE.start - WIRE.end;
  const cut = r.u * span;
  // kerf front = wire radius + spark gap ahead of the wire axis
  const front = WIRE.xw + WIRE.dw / 2 + 1.5;
  // the wire is threaded through a start hole WIRE.start px from the plate edge during the approach
  const plateX = front - cut - WIRE.start;
  return { ...r, cut, span, front, plateX, thread: r.phase === 'approach' ? EASE.inOut(r.w) : 1, wireRun: clamp(progress, 0, 1) * 900 };
}

// ───────────────────────────── electrochemical grinding ─────────────────────────────

export const ECG = { xc: 210, yc: 150, R: 92, gap: 3, top: 248, a: 14, len: 330 };

/** Work slides left under the wheel; the dissolved surface follows the wheel at the gap held by the grains. */
export function ecgFrame(progress: number) {
  const r = runPhase(progress);
  const yg = ECG.yc + ECG.R + ECG.gap;
  const yTop = yg - ECG.a;
  const half = Math.sqrt(Math.max(0, (ECG.R + ECG.gap) ** 2 - (yTop - ECG.yc) ** 2));
  const travel = ECG.len - 70;
  const xLeft = ECG.xc + half + 4 + (r.phase === 'approach' ? 30 * (1 - EASE.inOut(r.w)) : -r.u * travel);
  return { ...r, yg, yTop, half, xLeft, ground: Math.max(0, ECG.xc - xLeft), angle: clamp(progress, 0, 1) * 4 * 360 };
}

/** Work surface under the wheel at x (px): uncut, on the arc at the gap, or ground. */
export function ecgSurface(f: ReturnType<typeof ecgFrame>, x: number): number {
  if (f.phase === 'approach') return f.yTop;
  if (x <= ECG.xc) return f.yg;
  if (x >= ECG.xc + f.half) return f.yTop;
  return Math.max(f.yTop, ECG.yc + Math.sqrt(Math.max(0, (ECG.R + ECG.gap) ** 2 - (x - ECG.xc) ** 2)));
}

// ───────────────────────────── chemical machining ─────────────────────────────

/** Clean, mask, scribe, etch, demask. */
export const ETCH_STAGES: [string, number][] = [
  ['Clean', 0.07],
  ['Mask', 0.15],
  ['Scribe', 0.25],
  ['Etch', 0.9],
  ['Demask', 1],
];

/** Time to change the bath, share of the animation. */
export const DIP = 0.05;

export function etchFrame(d: number, Ef: number, tMin: number, progress: number) {
  const p = clamp(progress, 0, 1);
  const [c, m, s, e] = ETCH_STAGES.map((x) => x[1]);
  const stage = p < c ? 0 : p < m ? 1 : p < s ? 2 : p < e ? 3 : 4;
  // the part is lifted out of one tank and lowered into the next
  const ue = clamp((p - s - DIP) / (e - s - DIP), 0, 1);
  const k = 380 / (d * (7 + 2 * Ef));
  return {
    stage,
    k,
    /** Etched depth and undercut (mm), elapsed etch time (min). */
    depth: d * ue,
    under: Ef * d * ue,
    time: tMin * ue,
    ue,
    /** Mask coat (0..1), scribe knife travel (0..1), mask left after demasking (0..1). */
    coat: clamp((p - c) / (m - c), 0, 1),
    scribe: clamp((p - m) / (s - m), 0, 1),
    demask: 1 - clamp((p - e - DIP) / (1 - e - DIP), 0, 1),
    /** How deep the part hangs in the cleaning bath and in the etchant, 0..1. */
    clean: 1 - EASE.inOut(clamp((p - c + 0.02) / DIP, 0, 1)),
    dip: EASE.inOut(clamp((p - s) / DIP, 0, 1)) * (1 - EASE.inOut(clamp((p - e) / DIP, 0, 1))),
  };
}

// ───────────────────────────── traversing jets and beams ─────────────────────────────

/** Pierce, cut at constant traverse speed, stop: the cut front never moves back. */
export const TRAV = { x0: 120, span: 250, pierce: 0.1, stop: 0.93 };
export function traverseFrame(progress: number) {
  const p = clamp(progress, 0, 1);
  const pierce = clamp(p / TRAV.pierce, 0, 1);
  const u = clamp((p - TRAV.pierce) / (TRAV.stop - TRAV.pierce), 0, 1);
  return { pierce, u, x: TRAV.x0 + u * TRAV.span, phase: p < TRAV.pierce ? 'pierce' : p < TRAV.stop ? 'cut' : 'stop' };
}

// ───────────────────────────── ultrasonic machining ─────────────────────────────

/** Typical values: 20 kHz, amplitude 15–50 µm (25 µm drawn), grit about the amplitude. */
export const USM = { f: 20000, a: 0.025, cycles: 26, top: 238, hole: 70, A: 5, grain: 5 };

/** Tool face = floor − grain − A(1 − cos θ): it strikes the grains once per cycle, never goes through them. */
export function usmFrame(progress: number) {
  const r = runPhase(progress);
  const th = clamp(progress, 0, 1) * USM.cycles * 2 * Math.PI;
  const floor = USM.top + r.u * USM.hole;
  const lift = r.phase === 'approach' ? 40 * (1 - EASE.inOut(r.w)) : r.phase === 'retract' ? (r.u * USM.hole + 40) * EASE.inOut(r.w) : 0;
  const osc = USM.A * (1 - Math.cos(th));
  return { ...r, th, floor, face: floor - USM.grain - osc - lift, osc, lift, x: USM.a * Math.sin(th) };
}

// ───────────────────────────── electron beam drilling ─────────────────────────────

export const EBM = { holes: 4, pulses: 6, evac: 0.12, vent: 0.94 };
export function ebmFrame(progress: number) {
  const p = clamp(progress, 0, 1);
  const q = clamp((p - EBM.evac) / (EBM.vent - EBM.evac), 0, 1) * EBM.holes;
  const hole = Math.min(EBM.holes - 1, Math.floor(q));
  const w = q - hole;
  const pulse = Math.min(EBM.pulses, w * EBM.pulses * 1.25);
  const n = Math.floor(pulse);
  const on = p > EBM.evac && p < EBM.vent && n < EBM.pulses && pulse - n < 0.7;
  return { phase: p < EBM.evac ? 'evacuate' : p < EBM.vent ? 'drill' : 'vent', hole, pulses: Math.min(EBM.pulses, n), depth: Math.min(1, Math.min(EBM.pulses, pulse) / EBM.pulses), on, evac: clamp(p / EBM.evac, 0, 1), q };
}

// ───────────────────────────── physics probe ─────────────────────────────

export function ntProbe(v: Values, m: Material, progress: number): FrameProbe {
  const g = ntValues(v, m);
  if (g.mode === 'edm' || g.mode === 'ecm') {
    const f = sinkFrame(g.V, g.t, progress, g.mode === 'edm' ? 4 : 7);
    return {
      conserving: false,
      front: f.depth,
      gaps: f.phase === 'machining' ? { 'servo gap held': f.floor - f.face - f.gap } : {},
      rigid: { electrode: f.bpx },
      final: [{ name: 'removed volume b²h', drawnMm: f.b * f.b * (f.depth / f.k), expectedMm: g.V }],
    };
  }
  if (g.mode === 'wire_edm') {
    const f = wireFrame(progress);
    return { conserving: false, front: f.cut, rigid: { wire: WIRE.dw } };
  }
  if (g.mode === 'ecg') {
    const f = ecgFrame(progress);
    return { conserving: false, front: f.ground, gaps: f.phase === 'machining' ? { 'wheel gap held by the grains': f.yg - (ECG.yc + ECG.R) - ECG.gap } : {}, rigid: { wheel: ECG.R } };
  }
  if (g.mode === 'cm') {
    const f = etchFrame(g.d, g.Ef, g.t, progress);
    return {
      conserving: false,
      front: f.depth * f.k,
      final: [
        { name: 'etch depth', drawnMm: (f.depth * f.k) / f.k, expectedMm: g.d },
        { name: 'undercut', drawnMm: (f.under * f.k) / f.k, expectedMm: g.u },
      ],
    };
  }
  if (g.mode === 'usm') {
    const f = usmFrame(progress);
    const contact = f.phase === 'machining' && f.osc < 0.5;
    return { conserving: false, front: f.floor, gaps: contact ? { 'tool on the grains': f.floor - USM.grain - f.face } : {}, rigid: { grain: USM.grain } };
  }
  if (g.mode === 'ebm') {
    const f = ebmFrame(progress);
    return { conserving: false, front: f.hole + f.depth };
  }
  return { conserving: false, front: traverseFrame(progress).x };
}

/** Kept for the old API: phase name of the qualitative variants. */
export function qualPhase(mode: NonTradQualMode, progress: number): string {
  if (mode === 'ebm') {
    const f = ebmFrame(progress);
    return f.phase === 'evacuate' ? 'pumping the chamber down' : f.phase === 'drill' ? `drilling hole ${f.hole + 1} of ${EBM.holes}` : 'venting the chamber';
  }
  if (mode === 'usm') {
    const f = usmFrame(progress);
    return f.phase === 'machining' ? 'ultrasonic microchipping' : f.phase === 'approach' ? 'tool approaches the slurry' : 'tool retracts';
  }
  const f = traverseFrame(progress);
  const cut = { lbm: 'laser cutting the kerf', awjm: 'abrasive water-jet cutting', ajm: 'abrasive jet eroding the groove' }[mode];
  return f.phase === 'pierce' ? 'piercing' : f.phase === 'cut' ? cut : 'beam / jet off';
}

