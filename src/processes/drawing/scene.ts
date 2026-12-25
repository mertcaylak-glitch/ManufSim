/**
 * Geometry and motion of the drawing views (pure, no React). Everything is in drawn px with one scale for lengths and
 * diameters; speeds follow from the conserved volume flow. Single-die views show one stroke of a draw bench, the
 * tandem view shows a non-slip multi-die machine whose capstans turn at the speed of the wire that lies on them.
 */
import type { Pt } from '../../core/geometry2d';
import { flowMap, type FlowMap } from '../../core/kinematics';
import { DEG, clamp, lerp } from '../../core/numeric';
import type { FrameProbe } from '../../core/types';
import type { DrawParams, DrawProcessType, DrawSolution, PassResult } from './index';

/** Positions of the single-die view: exit of the cone, bearing length, gripped end at the start, pulled length. */
export const LAYOUT = { xE: 318, land: 18, front0: 448, stroke: 212, coneMax: 190 };
/** The load builds up before the stock moves; an overloaded product necks and breaks at T_BREAK. */
export const T_LOAD = 0.05;
export const T_BREAK = 0.2;

// ───────────────────────────── one die ─────────────────────────────

export interface PassScene {
  kind: DrawProcessType;
  tube: boolean;
  /** px per mm. */
  k: number;
  /** Outer half-heights and wall thicknesses before and after the die (px). */
  h0: number;
  hf: number;
  t0: number;
  tf: number;
  ri0: number;
  riF: number;
  /** First contact with the cone, end of the cone, end of the bearing land. */
  xC: number;
  xE: number;
  xL: number;
  /** Drawn half-angle (rad). */
  alpha: number;
  /** Outer and inner radius of the stock at x. */
  ro(x: number): number;
  ri(x: number): number;
  /** Radius of the internal tool at x, or -1 where there is none. */
  tool(x: number): number;
  /** Where the bore first touches the internal tool. */
  xTouch: number;
  map: FlowMap;
  /** Elongation A0/Af of the drawn sections. */
  R: number;
  /** Rear end of a tube and of the moving mandrel at the start (both stay behind the die during the stroke). */
  back0: number;
  mandrel0: number;
  broken: boolean;
  /** Something is drawn out of scale (then `note` says what). */
  schematic: boolean;
  note?: string;
}

const isTubeKind = (t: DrawProcessType) => t.startsWith('tube');

export function passScene(p: DrawParams, sol: DrawSolution): PassScene {
  const kind = p.drawType ?? 'wire_single';
  const tube = isTubeKind(kind);
  const h0 = clamp(16 + Math.sqrt(p.D0) * 5.6, 20, 50);
  const k = h0 / (p.D0 / 2);
  const hfTrue = (p.Df / 2) * k;
  const hf = Math.max(3.5, hfTrue);
  const t0True = (p.t0 ?? 0) * k;
  const tfTrue = (p.tf ?? 0) * k;
  const t0 = tube ? Math.min(h0 - 1, Math.max(3, t0True)) : h0;
  const tf = tube ? Math.min(hf, Math.max(2.2, tfTrue)) : hf;
  const ri0 = h0 - t0;
  const riF = hf - tf;
  const { xE } = LAYOUT;
  const travel = Math.max(h0 - hf, tube ? t0 - tf : 0);
  const tan = Math.tan(clamp(p.alpha, 1, 45) * DEG);
  const coneTrue = Math.max(1, travel / tan);
  const cone = clamp(coneTrue, 6, LAYOUT.coneMax);
  const xC = xE - cone;
  const alpha = Math.atan2(h0 - hf, cone);
  const ro = (x: number) => (x <= xC ? h0 : x >= xE ? hf : lerp(h0, hf, (x - xC) / cone));

  // internal tool: cylindrical plug / mandrel, or a floating plug whose cone is a little flatter than the die
  const hasTool = tube && kind !== 'tube_sinking';
  const fits = ri0 > riF + 0.3 && t0 >= tf;
  const beta = Math.max(0.55 * alpha, alpha - 2 * DEG);
  const cap = ri0 - Math.min(1.2, (ri0 - riF) * 0.3);
  const tool = (x: number): number => {
    if (!hasTool) return -1;
    if (!fits) return Math.min(ri0, riF);
    return kind === 'tube_floating_plug' ? Math.min(cap, riF + Math.max(0, xE - x) * Math.tan(beta)) : riF;
  };
  const ri = (x: number): number => {
    if (!tube) return 0;
    if (x <= xC) return ri0;
    if (x >= xE) return riF;
    const u = (x - xC) / cone;
    // free sinking with a linear wall change, or sinking until the bore meets the tool and wall reduction after that
    if (!hasTool || !fits) return ro(x) - lerp(t0, tf, u);
    return Math.max(ro(x) - t0, tool(x));
  };
  let xTouch = xE;
  if (hasTool && fits) for (let i = 200; i >= 0; i--) { const x = lerp(xC, xE, i / 200); if (ri(x) - tool(x) > 0.05) break; xTouch = x; }

  const a = (x: number) => ro(x) ** 2 - ri(x) ** 2;
  const map = flowMap({ pts: Array.from({ length: 49 }, (_, i) => { const x = lerp(xC, xE, i / 48); return { x, a: a(x) }; }) });
  const notes: string[] = [];
  if (Math.abs(cone - coneTrue) > 0.5) notes.push(cone < coneTrue ? 'die cone shortened' : 'die cone lengthened');
  if (hf - hfTrue > 0.05) notes.push('thin wire enlarged');
  if (tube && (Math.abs(t0 - t0True) > 0.05 || Math.abs(tf - tfTrue) > 0.05)) notes.push('thin wall enlarged');
  if (hasTool && !fits) notes.push('bore does not fit the tool, check D_f and t_f');
  return {
    kind, tube, k, h0, hf, t0, tf, ri0, riF, xC, xE, xL: xE + LAYOUT.land, alpha, ro, ri, tool, xTouch, map, R: map.R,
    back0: Math.min(46, xC - 24 - LAYOUT.stroke / map.R),
    mandrel0: Math.min(16, xC - 12 - LAYOUT.stroke),
    broken: sol.sigmaD >= sol.YfExit,
    schematic: notes.length > 0,
    note: notes.length ? notes.join(', ') : undefined,
  };
}

/** Strain of the material at x, normalised so that the drawn product carries exactly `eps`. */
export function strainAt(sc: PassScene, x: number, eps: number): number {
  const a0 = sc.h0 ** 2 - sc.ri0 ** 2;
  const a = sc.ro(x) ** 2 - sc.ri(x) ** 2;
  return (eps * Math.log(a0 / a)) / Math.log(sc.R);
}

export interface PassFrame {
  /** Travel of the stock before and behind the die (px). */
  inTravel: number;
  outTravel: number;
  /** Gripped end of the product and (tubes) the rear end. */
  front: number;
  back: number;
  /** Neck: position on the product, depth (fraction of the section) and half-width. */
  neck?: { x: number; d: number; w: number };
  /** Opening between the two fracture faces. */
  gap: number;
  parted: boolean;
  /** Pulling force as a fraction of its limit: F (steady) or Yf·Af (overload). */
  load: number;
}

const neckShape = (d: number, w: number) => (dx: number) => 1 - d * Math.exp(-((dx / w) ** 2));

export function passFrame(sc: PassScene, progress: number): PassFrame {
  const p = clamp(progress, 0, 1);
  const { front0, stroke } = LAYOUT;
  const { back0 } = sc;
  if (!sc.broken) {
    const out = stroke * clamp((p - T_LOAD) / (1 - T_LOAD), 0, 1);
    return { inTravel: out / sc.R, outTravel: out, front: front0 + out, back: back0 + out / sc.R, gap: 0, parted: false, load: clamp(p / T_LOAD, 0, 1) };
  }
  const s = clamp((p - T_LOAD) / (T_BREAK - T_LOAD), 0, 1);
  const out = stroke * 0.12 * s;
  const parted = p > T_BREAK;
  const w = Math.min(16, 8 + (sc.hf - sc.riF) * 0.45);
  const d = 0.62 * s * s;
  // the neck elongates: the volume it gives up moves the gripped end forward
  const f = neckShape(d, w);
  let stretch = 0;
  for (let i = -40; i < 40; i++) stretch += (1 - sectionRatio(sc, f(((i + 0.5) / 40) * 3 * w))) * ((3 * w) / 40);
  const gap = parted ? (stroke * 0.88 - stretch) * ((p - T_BREAK) / (1 - T_BREAK)) : 0;
  return {
    inTravel: out / sc.R,
    outTravel: out,
    front: front0 + out + stretch + gap,
    back: back0 + out / sc.R,
    neck: { x: sc.xL + 16 + out + stretch / 2, d, w },
    gap,
    parted,
    load: parted ? 0 : p <= T_LOAD ? p / T_LOAD : 1 - 0.3 * s * s,
  };
}

/** Area of the neck section relative to the product when the wall is thinned to the fraction q. */
function sectionRatio(sc: PassScene, q: number): number {
  const r = sc.riF + (sc.hf - sc.riF) * q;
  return (r * r - sc.riF ** 2) / (sc.hf ** 2 - sc.riF ** 2);
}

/** Outer radius of the product behind the die, neck included. */
export function productRadius(sc: PassScene, f: PassFrame, x: number): number {
  if (x <= sc.xL || !f.neck) return sc.ro(x);
  const dx = f.parted && x > f.neck.x ? x - f.gap - f.neck.x : x - f.neck.x;
  return sc.riF + (sc.hf - sc.riF) * neckShape(f.neck.d, f.neck.w)(Math.abs(dx) > 3 * f.neck.w ? 1e6 : dx);
}

export function passProbe(p: DrawParams, sol: DrawSolution, progress: number): FrameProbe {
  const sc = passScene(p, sol);
  const f = passFrame(sc, progress);
  const probe: FrameProbe = {
    phase: f.parted ? 'fracture' : progress < T_LOAD ? 'load' : 'drawing',
    front: f.front,
    gaps: { 'stock on the die cone': sc.ro(sc.xE) - sc.hf },
    rigid: { cone: sc.xE - sc.xC, bore: sc.hf },
    schematic: sc.schematic,
    final: [
      { name: 'exit diameter', drawnMm: (2 * sc.ro(sc.xL)) / sc.k, expectedMm: p.Df },
      { name: 'elongation', drawnMm: sc.R, expectedMm: sol.A0 / sol.Af },
      { name: 'cone length', drawnMm: (sc.xE - sc.xC) / sc.k, expectedMm: Math.max((p.D0 - p.Df) / 2, sc.tube ? (p.t0 ?? 0) - (p.tf ?? 0) : 0) / Math.tan(p.alpha * DEG) },
    ],
  };
  if (sc.tube) {
    // half section of the tube between its two ends: its volume must not change
    const parts = productPieces(sc, f).map((piece) => ({ pts: piece, kind: 'revolve' as const, axisY: 0 }));
    probe.material = parts;
  }
  return probe;
}

/** Upper half-section outlines (y measured from the axis, outer edge first) of the stock: one piece, or two after fracture. */
export function productPieces(sc: PassScene, f: PassFrame, xMin = f.back): Pt[][] {
  const outline = (a: number, b: number): Pt[] => {
    const xs = new Set<number>([a, b]);
    for (const x of [sc.xC, sc.xTouch, sc.xE, sc.xL]) if (x > a && x < b) xs.add(x);
    for (let i = 1; i < 24; i++) { const x = lerp(sc.xC, sc.xE, i / 24); if (x > a && x < b) xs.add(x); }
    if (f.neck) {
      const c = [f.neck.x, f.neck.x + f.gap];
      for (const x0 of c) for (let i = -24; i <= 24; i++) { const x = x0 + (i / 24) * 3 * f.neck.w; if (x > a && x < b) xs.add(x); }
    }
    const l = [...xs].sort((u, v) => u - v);
    const eps = 1e-6;
    const at = (x: number) => (x === a ? x + eps : x === b ? x - eps : x);
    return [...l.map((x) => ({ x, y: productRadius(sc, f, at(x)) })), ...l.map((x) => ({ x, y: sc.ri(x) })).reverse()];
  };
  if (f.parted && f.neck) return [outline(xMin, f.neck.x), outline(f.neck.x + f.gap, f.front)];
  return [outline(xMin, f.front)];
}

// ───────────────────────────── die ─────────────────────────────

export interface DieProfile {
  /** Half-sections (x, radius) of the sintered-carbide nib and of the steel casing it is shrunk into. */
  nib: Pt[];
  casing: Pt[];
  /** Lubricant in the entry bell, ahead of the first contact. */
  oil: Pt[];
  xFace: number;
  xBack: number;
  rOut: number;
  xA: number;
  rA: number;
  xB: number;
  rB: number;
}

/** Drawing die: entry bell, approach cone, bearing land and back relief. Used by the section view and the 3D view. */
export function dieProfile(xC: number, xE: number, xL: number, h0: number, hf: number, alpha: number, s: number): DieProfile {
  const e = clamp((xE - xC) * 0.3, 7, 24) * s;
  const xA = xC - e;
  const rA = h0 + e * Math.tan(Math.max(alpha, 4 * DEG));
  const xB = xA - 12 * s;
  const rB = rA + 11 * s;
  const rN = rB + 10 * s;
  const xR = xL + 12 * s;
  const xFace = xB - 14 * s;
  const xBack = xR + 14 * s;
  const rOut = rN + 20 * s;
  const q = (x: number, y: number): Pt => ({ x, y });
  return {
    casing: [q(xFace, rB + 9 * s), q(xB, rB), q(xB, rN), q(xR, rN), q(xR, hf + 9 * s), q(xBack, hf + 14 * s), q(xBack, rOut), q(xFace, rOut)],
    nib: [q(xB, rB), q(xA, rA), q(xC, h0), q(xE, hf), q(xL, hf), q(xR, hf + 7 * s), q(xR, rN), q(xB, rN)],
    oil: [q(xFace + 5, h0), q(xC, h0), q(xA, rA), q(xB, rB), q(xFace + 5, rB + 4)],
    xFace, xBack, rOut, xA, rA, xB, rB,
  };
}

// ───────────────────────────── tandem machine ─────────────────────────────

export interface Station {
  pass: PassResult;
  /** Half-heights of the wire before and after the die. */
  hin: number;
  hout: number;
  x0: number;
  x1: number;
  /** Capstan (last station: bull block) that pulls the wire through this die. */
  c: Pt;
  r: number;
  last: boolean;
  /** Dies between the previous shown station and this one that are not drawn, and the cut-out of the drawing there. */
  skipped: number;
  gap?: [number, number];
  xLeft: number;
}

export interface TandemScene {
  y0: number;
  k: number;
  stations: Station[];
  map: FlowMap;
  /** Entry travel over the run (px). */
  S: number;
  /** Index (0-based) of the first overloaded die, or -1. */
  fail: number;
  xFailTail: number;
  schematic: boolean;
  coneShort: boolean;
  /** Strain of the wire at x. */
  eps(x: number): number;
  half(x: number): number;
}

export const TANDEM = { W: 760, y0: 216, x0: 0 };

export function tandemScene(p: DrawParams, passes: readonly PassResult[]): TandemScene {
  const N = passes.length;
  const fail = passes.findIndex((q) => q.sigmaD >= q.YfExit);
  let idx = N <= 4 ? passes.map((_, i) => i) : [0, 1, N - 2, N - 1];
  if (fail >= 0 && !idx.includes(fail)) idx = [0, 1, fail, N - 1];
  idx.sort((a, b) => a - b);
  const n = idx.length;
  const h0 = clamp(5 + Math.sqrt(p.D0) * 1.6, 6, 13);
  const k = h0 / (p.D0 / 2);
  const tan = Math.tan(clamp(p.alpha, 1, 45) * DEG);
  const y0 = TANDEM.y0;
  const left = 34;
  const w = (TANDEM.W - left - 24) / n;
  let schematic = false;
  let coneShort = false;
  const stations = idx.map((i, j): Station => {
    const pass = passes[i];
    const hin = Math.max(1.5, (pass.Din / 2) * k);
    const hout = Math.max(1.3, (pass.Dout / 2) * k);
    if (hout > (pass.Dout / 2) * k + 0.02) schematic = true;
    const coneTrue = (hin - hout) / tan;
    const cone = clamp(coneTrue, 4, Math.min(46, w * 0.24));
    if (cone < coneTrue - 0.3) coneShort = true;
    const xLeft = left + w * j;
    const last = i === N - 1;
    const r = last ? Math.min(54, w * 0.25) : Math.min(44, w * 0.21);
    const x1 = xLeft + Math.max(w * 0.4, 62);
    return { pass, hin, hout, x0: x1 - cone, x1, c: { x: xLeft + w * 0.4 + (w * 0.6) / 2 + (last ? w * 0.02 : 0) + 8, y: y0 + hout + r }, r, last, skipped: j > 0 ? i - idx[j - 1] - 1 : 0, xLeft };
  });
  stations.forEach((s, j) => { if (s.skipped > 0) s.gap = [stations[j - 1].c.x + stations[j - 1].r * 0.8, s.xLeft + 18]; });
  const pts: { x: number; a: number }[] = [{ x: -60, a: stations[0].hin ** 2 }];
  stations.forEach((s, j) => {
    if (s.gap) pts.push({ x: s.gap[0], a: stations[j - 1].hout ** 2 }, { x: s.gap[1], a: s.hin ** 2 });
    for (let i = 0; i <= 8; i++) pts.push({ x: lerp(s.x0, s.x1, i / 8), a: lerp(s.hin, s.hout, i / 8) ** 2 });
  });
  const map = flowMap({ pts });
  const end = stations[n - 1].c.x;
  const S = Math.min(map.q(end) - map.q(stations[0].x0 - 70), 8000 / map.R);
  const half = (x: number) => {
    for (let j = 0; j < n; j++) {
      const s = stations[j];
      if (x < s.x0) return s.hin;
      if (x <= s.x1) return lerp(s.hin, s.hout, (x - s.x0) / (s.x1 - s.x0));
      const gap = stations[j + 1]?.gap;
      if (gap && x <= (gap[0] + gap[1]) / 2) return s.hout;
    }
    return stations[n - 1].hout;
  };
  const total = (q: PassResult) => (p.anneal ? q.eps : q.epsPre + q.eps);
  const eps = (x: number) => {
    let e = 0;
    for (const s of stations) {
      if (x < s.x0) return s.gap && x <= (s.gap[0] + s.gap[1]) / 2 ? e : s.pass.epsPre;
      e = total(s.pass);
      if (x <= s.x1) return s.pass.epsPre + 2 * Math.log(s.hin / half(x)) * (s.pass.eps / (2 * Math.log(s.hin / s.hout)));
    }
    return e;
  };
  const f = fail >= 0 ? stations.find((s) => s.pass.index === fail + 1) : undefined;
  return { y0, k, stations, map, S, fail, xFailTail: f ? f.x1 + 14 : 0, schematic, coneShort, eps, half };
}

export interface TandemFrame {
  /** Entry-equivalent travel before and behind the broken die (equal while the wire is whole). */
  up: number;
  down: number;
  parted: boolean;
  /** Free end of the wire that is still on the capstan after a break. */
  tail: number;
  /** Rotation of every shown capstan (degrees, clockwise) and its surface travel (px). */
  spin: { deg: number; travel: number }[];
}

export function tandemFrame(sc: TandemScene, progress: number): TandemFrame {
  const p = clamp(progress, 0, 1);
  const a0 = sc.stations[0].hin ** 2;
  const ratio = (s: Station) => a0 / s.hout ** 2;
  let up = sc.S * p;
  let down = up;
  let parted = false;
  let tail = 0;
  if (sc.fail >= 0) {
    const st = sc.stations.find((s) => s.pass.index === sc.fail + 1) as Station;
    up = sc.S * Math.min(p, T_BREAK);
    down = up;
    parted = p > T_BREAK;
    if (parted) {
      // the break detector stops the drive: the capstans behind the break coast to rest
      const coast = (st.c.x - sc.xFailTail) * 0.72;
      const u = clamp((p - T_BREAK) / 0.35, 0, 1);
      const d = coast * (1 - (1 - u) ** 2);
      tail = sc.xFailTail + d;
      down = up + d / ratio(st);
    }
  }
  return {
    up,
    down,
    parted,
    tail,
    spin: sc.stations.map((s) => {
      const t = (sc.fail >= 0 && s.pass.index < sc.fail + 1 ? up : down) * ratio(s);
      return { travel: t, deg: ((t / s.r) * 180) / Math.PI };
    }),
  };
}
