/** Parameters and formulas of the sheet-metal module that both the solver and the drawings need. */
import { DEG } from '../../core/numeric';
import type { Values } from '../../core/types';
import { num, str } from '../../core/values';
import type { Material } from '../../materials/materials';

export type SheetMode =
  | 'shearing'
  | 'guillotine'
  | 'nesting'
  | 'bending'
  | 'u_bending'
  | 'wipe_bending'
  | 'roll_bending'
  | 'beading'
  | 'deep_drawing'
  | 'ironing'
  | 'stretch_forming'
  | 'hydroforming'
  | 'spinning'
  | 'fld';

export const MODES: SheetMode[] = [
  'shearing',
  'guillotine',
  'nesting',
  'bending',
  'u_bending',
  'wipe_bending',
  'roll_bending',
  'beading',
  'deep_drawing',
  'ironing',
  'stretch_forming',
  'hydroforming',
  'spinning',
  'fld',
];

export interface SheetParams {
  mode: SheetMode;
  t: number;
  Dblank: number;
  Lshear: number;
  aClear: number;
  Ri: number;
  alphaBend: number;
  wBend: number;
  Wdie: number;
  kbf: number;
  /** Blank diameter: given, or from the cup height, D₀ = √(D_p² + 4D_p·h). */
  Db: number;
  fromHeight: boolean;
  Dp: number;
  Rd: number;
  wS: number;
  l0s: number;
  l1s: number;
  pForm: number;
  alphaCone: number;
  fSpin: number;
  kba: number;
  RA: number;
  Dcav: number;
  Lline: number;
  lambda: number;
  sBridge: number;
  eMargin: number;
  rows: number;
  staggered: boolean;
  R0: number;
  R45: number;
  R90: number;
  ldrGiven: boolean;
  LDRval: number;
  tIron: number;
  Hcup0: number;
  UTS: number;
  Y: number;
  E: number;
  K: number;
  n: number;
}

export function readSheet(v: Values, m: Material): SheetParams {
  const md = str(v, 'mode');
  const deep = md === 'deep_drawing' || !(MODES as string[]).includes(md);
  const fromHeight = deep && str(v, 'blankFrom') === 'height';
  return {
    mode: (MODES as string[]).includes(md) ? (md as SheetMode) : 'deep_drawing',
    t: num(v, 't'),
    Dblank: num(v, 'Dblank'),
    Lshear: num(v, 'Lshear') || 0,
    aClear: num(v, 'aClear'),
    Ri: num(v, 'Ri'),
    alphaBend: num(v, 'alphaBend'),
    wBend: num(v, 'wBend'),
    Wdie: num(v, 'Wdie'),
    kbf: num(v, 'kbf'),
    Db: fromHeight ? Math.sqrt(num(v, 'Dp') ** 2 + 4 * num(v, 'Dp') * num(v, 'hCup')) : num(v, 'Db'),
    fromHeight,
    Dp: num(v, 'Dp'),
    Rd: num(v, 'Rd'),
    wS: num(v, 'wS'),
    l0s: num(v, 'l0s'),
    l1s: num(v, 'l1s'),
    pForm: num(v, 'pForm'),
    alphaCone: num(v, 'alphaCone'),
    fSpin: num(v, 'fSpin'),
    kba: num(v, 'kba'),
    RA: num(v, 'RA'),
    Dcav: num(v, 'Dcav'),
    Lline: num(v, 'Lline'),
    lambda: num(v, 'lambda') || 0,
    sBridge: num(v, 'sBridge') || 0,
    eMargin: num(v, 'eMargin') || 0,
    rows: Math.max(1, Math.round(num(v, 'rows') || 1)),
    staggered: str(v, 'layout') !== 'inline',
    R0: num(v, 'R0'),
    R45: num(v, 'R45'),
    R90: num(v, 'R90'),
    ldrGiven: str(v, 'ldrSource') === 'given',
    LDRval: num(v, 'LDRval'),
    tIron: num(v, 'tIron'),
    Hcup0: num(v, 'Hcup0'),
    UTS: m.UTS,
    Y: m.Y,
    E: m.E,
    K: m.K,
    n: m.n,
  };
}

/** Bend angle used by the bending modes (a U-die makes two 90° bends). */
export const bendAngle = (p: SheetParams) => (p.mode === 'u_bending' ? 90 : p.alphaBend);

/** Springback: R_i/R_f = 4u³ − 3u + 1 (u = R_iY/ET) and K_s = α_f/α_i = (2R_i/T + 1)/(2R_f/T + 1). */
export function springback(p: SheetParams, Ri = p.Ri, alpha = bendAngle(p)) {
  const u = (Ri * p.Y) / (p.E * 1000 * p.t);
  const ratio = 4 * u ** 3 - 3 * u + 1;
  const Rf = ratio > 1e-6 ? Ri / ratio : Infinity;
  const Ks = Number.isFinite(Rf) ? (2 * Ri / p.t + 1) / (2 * Rf / p.t + 1) : 0;
  const alphaFinal = alpha * Ks;
  return { u, ratio, Rf, Ks, alphaFinal, dAlpha: alpha - alphaFinal };
}

/** Anisotropy & deep drawability. */
export function drawability(p: SheetParams) {
  const Rbar = (p.R0 + 2 * p.R45 + p.R90) / 4;
  const dR = (p.R0 - 2 * p.R45 + p.R90) / 2;
  const LDRfit = 2.3 * Math.pow(Math.max(Rbar, 1e-9), 0.14);
  const LDR = p.ldrGiven ? p.LDRval : LDRfit;
  return { Rbar, dR, LDRfit, LDR, D0max: LDR * p.Dp, Dpmin: p.Db / LDR };
}

/** Straight-blade shearing: area being sheared at one instant. */
export function guillotineArea(p: SheetParams) {
  const l = p.lambda > 1e-9 ? p.t / Math.tan(p.lambda * DEG) : Infinity;
  const whole = !(l < p.Lline);
  const A = whole ? p.Lline * p.t : p.t * l;
  return { l, whole, A, F: 0.7 * p.UTS * A, stroke: p.t + p.Lline * Math.tan(p.lambda * DEG) };
}

/** Ironing: cup wall as a tube A = π(D_p + T)T; ideal drawing model σ = Ȳε. */
export function ironing(p: SheetParams, t1 = p.tIron) {
  const A0 = Math.PI * (p.Dp + p.t) * p.t;
  const A1 = Math.PI * (p.Dp + t1) * t1;
  const eps = Math.log(A0 / A1);
  const Ybar = (p.K * Math.pow(Math.max(eps, 0), p.n)) / (p.n + 1);
  return { A0, A1, eps, Ybar, sigma: Ybar * eps, F: Ybar * eps * A1, H1: (p.Hcup0 * A0) / A1, red: (1 - t1 / p.t) * 100 };
}
