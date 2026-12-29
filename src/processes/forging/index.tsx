import { useMemo, useState } from 'react';
import type {
  ChartSpec,
  ComputeResult,
  InputField,
  OutputValue,
  ProcessModule,
  Step,
  Values,
  ViewProps,
  Warning,
} from '../../core/types';
import { fmt, fmtScaled, scaleEnergy, scaleForce, scalePower, texNum, texQ, texScaled } from '../../core/format';
import { getMetalPalette } from '../../core/colormap';
import { bisect, clamp, finiteExp, integrate, lerp, linspace } from '../../core/numeric';
import { num, str } from '../../core/values';
import type { Material, MaterialPropKey } from '../../materials/materials';
import { ContourBar } from '../../components/svg/ContourBar';
import { Hud, Sheet, StageStrip } from '../../components/svg/SceneView';
import { EASE, cycles } from '../../core/kinematics';
import { H as FORGE_H, W as FORGE_W, forgingDrawing, forgingScale, type ForgeDrawInput } from './draw';
import { forgingSolid } from './solid';
import { forgingFrame, forgingProbe, forgingScene } from './scene';
import { tr } from '../../i18n';

/**
 * Forging (Kalpakjian Ch. 6).
 *   ε = ln(h0/h), Yf = K εⁿ (cold) · Yf = C ε̇ᵐ with ε̇ = v/h (hot) · or Yf given at the forging temperature
 *   open die, cylinder     F = Yf π r² (1 + 2μr / 3h),  r = r0 √(h0/h)
 *   open die, plane strain F = (2/√3) Yf (2a) w (1 + μa/h),  2a = 2a0 h0/h
 *   impression die         F = Kp Yf A (A incl. flash)
 *   P = F v; intermediate anneal resets the strain: ε = ln(h_anneal/h)
 */

export type ForgingMode = 'closed' | 'open_cyl' | 'open_rect' | 'flashless' | 'orbital' | 'heading' | 'piercing';
export type ForgingMachine = 'hammer' | 'crank' | 'hydraulic';
export type FlowModel = 'cold' | 'hot_rate' | 'given';

const MODES: ForgingMode[] = ['closed', 'open_cyl', 'open_rect', 'flashless', 'orbital', 'heading', 'piercing'];
const MACHINES: ForgingMachine[] = ['hammer', 'crank', 'hydraulic'];
const FLOWS: FlowModel[] = ['cold', 'hot_rate', 'given'];
const pick = <T extends string>(v: string, all: readonly T[], d: T): T => ((all as readonly string[]).includes(v) ? (v as T) : d);

export interface ForgingParams {
  mode: ForgingMode;
  machine: ForgingMachine;
  flow?: FlowModel;
  D0: number;
  h0: number;
  hf: number;
  a0: number;
  w: number;
  mu: number;
  annealH: number;
  Kp: number;
  Aproj: number;
  flashT?: number;
  Dpunch?: number;
  orbFrac?: number;
  /** hot, strain-rate model σ = C ε̇ᵐ */
  C?: number;
  m?: number;
  /** hot, flow stress given at the forging temperature */
  Yhot?: number;
  mTup: number;
  vImpact: number; // m/s
  blows: number;
  etaBlow?: number; // %
  spm: number;
  vRam: number; // mm/s (crank & hydraulic, at the end of the stroke)
  pressCap?: number; // MN
  powerCap?: number; // kW
  hEval?: number; // mm
  K: number;
  n: number;
}

/** An orbital forging machine is a press of its own kind: a hydraulic ram below a rocking die. */
const machineOf = (v: Values): ForgingMachine => (str(v, 'mode') === 'orbital' ? 'hydraulic' : pick(str(v, 'machine'), MACHINES, 'hydraulic'));

export function readForging(v: Values, m: Material): ForgingParams {
  return {
    mode: pick(str(v, 'mode'), MODES, 'open_cyl'),
    machine: machineOf(v),
    flow: pick(str(v, 'flow'), FLOWS, 'cold'),
    D0: num(v, 'D0'),
    h0: num(v, 'h0'),
    hf: num(v, 'hf'),
    a0: num(v, 'a0'),
    w: num(v, 'w'),
    mu: num(v, 'mu') || 0,
    annealH: num(v, 'annealH') || 0,
    Kp: num(v, 'Kp'),
    Aproj: num(v, 'Aproj'),
    Dpunch: num(v, 'Dpunch'),
    orbFrac: num(v, 'orbFrac'),
    C: num(v, 'C'),
    m: num(v, 'mRate'),
    Yhot: num(v, 'Yhot'),
    mTup: num(v, 'mTup'),
    vImpact: num(v, 'vImpact'),
    blows: Math.max(1, Math.round(num(v, 'blows') || 1)),
    etaBlow: num(v, 'etaBlow') || 80,
    spm: num(v, 'spm'),
    vRam: num(v, 'vRam'),
    pressCap: num(v, 'pressCap') || 0,
    powerCap: num(v, 'powerCap') || 0,
    hEval: num(v, 'hEval') || 0,
    K: m.K,
    n: m.n,
  };
}

const usesFriction = (mode: ForgingMode) => mode === 'open_cyl' || mode === 'open_rect' || mode === 'heading' || mode === 'orbital';
const cylLike = (mode: ForgingMode) => mode === 'open_cyl' || mode === 'heading' || mode === 'orbital';
const dieClosing = (mode: ForgingMode) => mode === 'closed' || mode === 'flashless';

/** Die speed at the end of the stroke, mm/s (hammer: impact speed). */
export function endSpeed(p: ForgingParams): number {
  return p.machine === 'hammer' ? p.vImpact * 1000 : p.vRam;
}

export interface ForgingState {
  h: number;
  epsTotal: number;
  epsEffective: number;
  /** true strain rate ε̇ = v/h (hot strain-rate model), 1/s */
  rate: number;
  Yf: number;
  /** cylinder radius r, plane-strain half-length a, or equivalent radius of the projected area */
  rOrA: number;
  A: number;
  /** pressure multiplying factor: F = kf · Yf · A */
  kf: number;
  pPeak: number;
  F: number;
  /** force without friction (open-die modes) */
  F0: number;
  P: number;
}

export function flowStress(p: ForgingParams, eps: number, h: number): { Yf: number; rate: number } {
  const flow = p.flow ?? 'cold';
  if (flow === 'given') return { Yf: p.Yhot ?? 0, rate: NaN };
  if (flow === 'hot_rate') {
    const rate = endSpeed(p) / h;
    return { Yf: (p.C ?? 0) * Math.pow(rate, p.m ?? 0), rate };
  }
  // Cold: Yf = K εⁿ; as the process begins the strain is taken at the yield point (ε ≈ 0.002).
  return { Yf: p.K * Math.pow(Math.max(eps, 0.002), p.n), rate: NaN };
}

export function stateAtHeight(p: ForgingParams, h: number): ForgingState {
  const epsTotal = Math.log(p.h0 / h);
  const annealed = p.annealH > h && p.annealH < p.h0;
  const epsEffective = Math.max(0, Math.log((annealed ? p.annealH : p.h0) / h));
  const { Yf, rate } = flowStress(p, epsEffective, h);
  const v = endSpeed(p) / 1000; // m/s
  const done = (st: Omit<ForgingState, 'h' | 'epsTotal' | 'epsEffective' | 'rate' | 'Yf' | 'P'>): ForgingState => ({
    h,
    epsTotal,
    epsEffective,
    rate,
    Yf,
    ...st,
    P: st.F * v,
  });

  if (cylLike(p.mode)) {
    const r = (p.D0 / 2) * Math.sqrt(p.h0 / h);
    const A = Math.PI * r * r;
    const fric = 1 + (2 * p.mu * r) / (3 * h);
    const frac = p.mode === 'orbital' ? clamp((p.orbFrac ?? 20) / 100, 0.01, 1) : 1;
    return done({ rOrA: r, A, kf: fric * frac, pPeak: Yf * finiteExp((2 * p.mu * r) / h), F: Yf * A * fric * frac, F0: Yf * A * frac });
  }
  if (p.mode === 'open_rect') {
    const a = (p.a0 / 2) * (p.h0 / h);
    const A = 2 * a * p.w;
    const Yp = (2 / Math.sqrt(3)) * Yf;
    const fric = 1 + (p.mu * a) / h;
    return done({ rOrA: a, A, kf: (2 / Math.sqrt(3)) * fric, pPeak: Yp * finiteExp((2 * p.mu * a) / h), F: Yp * A * fric, F0: Yp * A });
  }
  if (p.mode === 'piercing') {
    const rp = (p.Dpunch ?? 0) / 2;
    const A = Math.PI * rp * rp;
    return done({ rOrA: rp, A, kf: 3, pPeak: 3 * Yf, F: 3 * Yf * A, F0: 3 * Yf * A });
  }
  // Impression-die / flashless: schematic load–stroke curve ending at F = Kp·Yf·A at die closure.
  const s = clamp((p.h0 - h) / Math.max(1e-9, p.h0 - p.hf), 0, 1);
  const kf = s < 0.78 ? 1.3 + (2.6 - 1.3) * (s / 0.78) : 2.6 + (p.Kp - 2.6) * Math.pow((s - 0.78) / 0.22, 2.2);
  const A = p.Aproj * (0.45 + 0.55 * Math.pow(s, 0.7));
  const F = kf * Yf * A;
  return done({ rOrA: Math.sqrt(p.Aproj / Math.PI), A, kf, pPeak: kf * Yf, F, F0: F });
}

export interface ForgingKinematics {
  /** Workpiece height (mm). */
  hWork: number;
  /** Upper die / tup lift above the workpiece (mm). */
  liftMm: number;
  impactFlash: number;
  blowIndex: number;
  crankDeg: number;
  /** The upper die is pressing on the workpiece. */
  inContact: boolean;
  /** Press stalls at this height (capacity reached), or null. */
  hStop: number | null;
  /** Height reached after the last blow / stroke. */
  hEnd: number;
  /** Crank radius and connecting-rod length (mm) for the slider-crank drawing. */
  crank?: { R: number; L: number };
}

const blowCache = new Map<string, number[]>();

/** Heights after each hammer blow: every blow delivers η·½mv², absorbed as ∫F dh (J). */
export function hammerHeights(p: ForgingParams): number[] {
  const key = JSON.stringify(p);
  const hit = blowCache.get(key);
  if (hit) return hit;
  const E = ((p.etaBlow ?? 80) / 100) * 0.5 * p.mTup * p.vImpact * p.vImpact;
  const work = (a: number, b: number) => integrate((h) => stateAtHeight(p, h).F / 1000, a, b, 120);
  const hs = [p.h0];
  for (let i = 0; i < p.blows; i++) {
    const h = hs[i];
    if (h <= p.hf + 1e-9 || !(E > 0)) {
      hs.push(h);
      continue;
    }
    if (work(p.hf, h) <= E) hs.push(p.hf);
    else {
      const hn = bisect((x) => work(x, h) - E, p.hf, h);
      hs.push(Number.isFinite(hn) ? hn : h);
    }
  }
  if (blowCache.size > 64) blowCache.clear();
  blowCache.set(key, hs);
  return hs;
}

/** Height at which the press force reaches its capacity (open-die modes), or null. */
function stallHeight(p: ForgingParams): number | null {
  const cap = (p.pressCap ?? 0) * 1e6;
  if (p.machine !== 'hydraulic' || !(cap > 0) || dieClosing(p.mode)) return null;
  if (stateAtHeight(p, p.hf).F <= cap) return null;
  if (stateAtHeight(p, p.h0 * (1 - 1e-9)).F >= cap) return p.h0;
  const h = bisect((x) => stateAtHeight(p, x).F - cap, p.hf, p.h0 * (1 - 1e-9));
  return Number.isFinite(h) ? h : null;
}

/** Hydraulic press: share of the playback spent on the fast approach stroke. */
const HYD_APPROACH = 0.12;

/** Crank-press timeline: θ goes 25° → 235° linearly in time; BDC (180°) at this progress. */
export const CRANK_BDC = (180 - 25) / 210;

/**
 * Machine kinematics at playback progress ∈ [0, 1].
 * - Hammer: `blows` drop → impact → rebound cycles; each blow's Δh comes from its energy.
 * - Crank press: slider-crank, θ uniform in time, ram speed → 0 at bottom dead centre.
 * - Hydraulic press: constant ram speed; stalls when the force reaches the press capacity.
 */
export function machineKinematics(p: ForgingParams, progress: number): ForgingKinematics {
  const dS = p.h0 - p.hf;
  const t = clamp(progress, 0, 1);
  if (p.machine === 'hammer') {
    const hs = hammerHeights(p);
    const N = p.blows;
    const { i, u } = cycles(t, N);
    const drop = Math.max(12, 0.5 * p.h0);
    const hBefore = hs[i];
    const hAfter = hs[i + 1];
    const last = i === N - 1;
    const base = { blowIndex: i + 1, crankDeg: 0, hStop: null, hEnd: hs[N] };
    if (u < 0.42) {
      const f = u / 0.42;
      return { ...base, hWork: hBefore, liftMm: drop * (1 - f * f), impactFlash: 0, inContact: false };
    }
    if (u < 0.58) {
      const f = (u - 0.42) / 0.16;
      // fastest at first contact, comes to rest when the blow energy is absorbed
      return { ...base, hWork: lerp(hBefore, hAfter, EASE.out2(f)), liftMm: 0, impactFlash: Math.sin(f * Math.PI), inContact: true };
    }
    if (last) return { ...base, hWork: hAfter, liftMm: 0, impactFlash: 0, inContact: true };
    const f = (u - 0.58) / 0.42;
    const liftMm = drop * Math.sin(f * (Math.PI / 2));
    return { ...base, hWork: hAfter, liftMm, impactFlash: 0, inContact: liftMm <= 1e-9 };
  }

  if (p.machine === 'crank') {
    const approach = 0.15 * dS + 0.05 * p.h0 + 1;
    const R = (dS + approach) / 2;
    const L = 2.5 * R;
    const thetaDeg = lerp(25, 235, t);
    const th = (thetaDeg * Math.PI) / 180;
    // height of the ram above bottom dead centre
    const y = R * (1 + Math.cos(th)) + L - Math.sqrt(L * L - R * R * Math.sin(th) ** 2);
    const down = thetaDeg <= 180;
    const contact = down && y <= dS;
    return {
      hWork: down ? (contact ? p.hf + y : p.h0) : p.hf,
      liftMm: down ? Math.max(0, y - dS) : y,
      impactFlash: 0,
      blowIndex: 1,
      crankDeg: thetaDeg,
      inContact: contact,
      hStop: null,
      hEnd: p.hf,
      crank: { R, L },
    };
  }

  // hydraulic: fast approach, then pressing at constant ram speed (stalls at the press capacity)
  const hStop = stallHeight(p);
  const base = { impactFlash: 0, blowIndex: 1, crankDeg: 0, hStop, hEnd: hStop ?? p.hf };
  const tApp = HYD_APPROACH;
  if (t < tApp) return { ...base, hWork: p.h0, liftMm: 0.25 * p.h0 * (1 - EASE.inOut(t / tApp)), inContact: false };
  const h = lerp(p.h0, p.hf, (t - tApp) / (1 - tApp));
  return { ...base, hWork: hStop !== null ? Math.max(h, hStop) : h, liftMm: 0, inContact: true };
}

const modeIs = (v: Values, ...m: ForgingMode[]) => (m as string[]).includes(str(v, 'mode'));
const machineIs = (v: Values, ...m: ForgingMachine[]) => m.includes(machineOf(v));
const flowIs = (v: Values, f: FlowModel) => (str(v, 'flow') || 'cold') === f;

const inputs: InputField[] = [
  {
    key: 'mode',
    label: 'Forging operation & die type',
    group: 'Operation & Equipment',
    kind: 'select',
    default: 'open_cyl',
    options: [
      { value: 'open_cyl', label: 'Open-die upsetting — cylinder (axisymmetric)' },
      { value: 'open_rect', label: 'Open-die forging — rectangular block, plane strain (width constant)' },
      { value: 'closed', label: 'Impression-die (closed-die) forging with flash' },
      { value: 'flashless', label: 'Flashless (true closed-die) precision forging' },
      { value: 'heading', label: 'Heading — upsetting a bolt / rivet head' },
      { value: 'piercing', label: 'Piercing / hubbing — punch indents a cavity' },
      { value: 'orbital', label: 'Orbital (rotary) forging — partial die contact' },
    ],
  },
  {
    key: 'machine',
    label: 'Forging machine',
    group: 'Operation & Equipment',
    kind: 'select',
    default: 'hydraulic',
    showIf: (v) => !modeIs(v, 'orbital'),
    options: [
      { value: 'hydraulic', label: 'Hydraulic press (slow, controlled ram speed)' },
      { value: 'crank', label: 'Mechanical crank press (eccentric & flywheel)' },
      { value: 'hammer', label: 'Drop / power hammer (impact blows)' },
    ],
  },
  {
    key: 'flow',
    label: 'Flow stress',
    group: 'Material Flow Stress',
    kind: 'select',
    default: 'cold',
    options: [
      { value: 'cold', label: 'Cold forging: Y_f = K εⁿ (material K, n)' },
      { value: 'hot_rate', label: 'Hot forging: Y_f = C ε̇ᵐ with strain rate ε̇ = v/h' },
      { value: 'given', label: 'Hot forging: flow stress Y_f given at the forging temperature' },
    ],
  },
  {
    key: 'C',
    label: 'Strength constant (hot)',
    symbol: 'C',
    unit: 'MPa',
    group: 'Material Flow Stress',
    kind: 'number',
    min: 0.1,
    max: 2000,
    default: 120,
    showIf: (v) => flowIs(v, 'hot_rate'),
  },
  {
    key: 'mRate',
    label: 'Strain-rate sensitivity exponent',
    symbol: 'm',
    group: 'Material Flow Stress',
    kind: 'number',
    min: 0,
    max: 1,
    default: 0.1,
    showIf: (v) => flowIs(v, 'hot_rate'),
  },
  {
    key: 'Yhot',
    label: 'Flow stress at forging temperature',
    symbol: 'Y_f',
    unit: 'MPa',
    group: 'Material Flow Stress',
    kind: 'number',
    min: 0.1,
    max: 3000,
    default: 100,
    help: 'Negligible strain hardening (n ≈ 0) at hot-working temperatures.',
    showIf: (v) => flowIs(v, 'given'),
  },
  {
    key: 'D0',
    label: 'Initial diameter (heading: stock diameter)',
    symbol: 'D_0',
    unit: 'mm',
    group: 'Workpiece Geometry',
    kind: 'number',
    min: 0.5,
    max: 5000,
    default: 50,
    showIf: (v) => modeIs(v, 'open_cyl', 'heading', 'orbital', 'piercing'),
  },
  {
    key: 'a0',
    label: 'Initial length in the flow direction',
    symbol: '2a_0',
    unit: 'mm',
    group: 'Workpiece Geometry',
    kind: 'number',
    min: 0.5,
    max: 5000,
    default: 40,
    showIf: (v) => modeIs(v, 'open_rect'),
  },
  {
    key: 'w',
    label: 'Width (constant, plane strain)',
    symbol: 'w',
    unit: 'mm',
    group: 'Workpiece Geometry',
    kind: 'number',
    min: 0.5,
    max: 10000,
    default: 50,
    showIf: (v) => modeIs(v, 'open_rect'),
  },
  {
    key: 'Aproj',
    label: 'Projected area (including any flash)',
    symbol: 'A',
    unit: 'mm²',
    group: 'Workpiece Geometry',
    kind: 'number',
    min: 1,
    max: 1e8,
    default: 6000,
    showIf: (v) => modeIs(v, 'closed', 'flashless'),
  },
  {
    key: 'Dpunch',
    label: 'Punch diameter',
    symbol: 'D_p',
    unit: 'mm',
    group: 'Workpiece Geometry',
    kind: 'number',
    min: 0.5,
    max: 5000,
    default: 25,
    showIf: (v) => modeIs(v, 'piercing'),
  },
  {
    key: 'h0',
    label: 'Initial height',
    symbol: 'h_0',
    unit: 'mm',
    group: 'Workpiece Geometry',
    kind: 'number',
    min: 0.1,
    max: 5000,
    default: 80,
  },
  {
    key: 'hf',
    label: 'Final height (piercing: thickness under the punch)',
    symbol: 'h_f',
    unit: 'mm',
    group: 'Workpiece Geometry',
    kind: 'number',
    min: 0.05,
    max: 4999,
    default: 40,
  },
  {
    key: 'mu',
    label: 'Die–workpiece friction coefficient',
    symbol: '\\mu',
    group: 'Friction & Die Factors',
    kind: 'number',
    min: 0,
    max: 1,
    default: 0.15,
    showIf: (v) => modeIs(v, 'open_cyl', 'open_rect', 'heading', 'orbital'),
  },
  {
    key: 'Kp',
    label: 'Pressure multiplying factor',
    symbol: 'K_p',
    group: 'Friction & Die Factors',
    kind: 'number',
    min: 1,
    max: 20,
    default: 8,
    help: 'Simple shape without flash 3–5 · simple with flash 5–8 · complex with flash 8–12.',
    showIf: (v) => modeIs(v, 'closed', 'flashless'),
  },
  {
    key: 'orbFrac',
    label: 'Die contact fraction (orbital)',
    symbol: 'f_c',
    unit: '%',
    group: 'Friction & Die Factors',
    kind: 'number',
    min: 1,
    max: 100,
    default: 20,
    help: 'The rocking die touches only part of the top surface; F ≈ f_c × conventional upsetting force.',
    showIf: (v) => modeIs(v, 'orbital'),
  },
  {
    key: 'annealH',
    label: 'Intermediate anneal at height (0 = none)',
    symbol: 'h_{\\text{anneal}}',
    unit: 'mm',
    group: 'Friction & Die Factors',
    kind: 'number',
    min: 0,
    max: 5000,
    default: 0,
    help: 'Annealing removes the strain hardening: afterwards ε = ln(h_anneal / h).',
    showIf: (v) => flowIs(v, 'cold'),
  },
  {
    key: 'vRam',
    label: 'Ram (die) speed at end of stroke',
    symbol: 'v',
    unit: 'mm/s',
    group: 'Machine, Capacity & Speed',
    kind: 'number',
    min: 0.001,
    max: 20000,
    default: 10,
    showIf: (v) => machineIs(v, 'hydraulic', 'crank'),
  },
  {
    key: 'spm',
    label: 'Crank press stroke rate',
    symbol: 'N_s',
    unit: 'spm',
    group: 'Machine, Capacity & Speed',
    kind: 'number',
    min: 1,
    max: 500,
    default: 45,
    showIf: (v) => machineIs(v, 'crank'),
  },
  {
    key: 'pressCap',
    label: 'Press capacity (0 = not checked)',
    symbol: 'F_{\\text{cap}}',
    unit: 'MN',
    group: 'Machine, Capacity & Speed',
    kind: 'number',
    min: 0,
    max: 1000,
    default: 1.5,
    help: 'Also finds the smallest height the press can reach in one stroke.',
    showIf: (v) => machineIs(v, 'hydraulic', 'crank'),
  },
  {
    key: 'powerCap',
    label: 'Press power rating (0 = not checked)',
    symbol: 'P_{\\text{cap}}',
    unit: 'kW',
    group: 'Machine, Capacity & Speed',
    kind: 'number',
    min: 0,
    max: 1e6,
    default: 10,
    help: 'Largest allowed ram speed v = P / F at the end of the stroke.',
    showIf: (v) => machineIs(v, 'hydraulic', 'crank'),
  },
  {
    key: 'mTup',
    label: 'Hammer ram (tup) mass',
    symbol: 'm',
    unit: 'kg',
    group: 'Machine, Capacity & Speed',
    kind: 'number',
    min: 1,
    max: 100000,
    default: 1000,
    showIf: (v) => machineIs(v, 'hammer'),
  },
  {
    key: 'vImpact',
    label: 'Hammer impact speed',
    symbol: 'v',
    unit: 'm/s',
    group: 'Machine, Capacity & Speed',
    kind: 'number',
    min: 0.1,
    max: 30,
    default: 6,
    showIf: (v) => machineIs(v, 'hammer'),
  },
  {
    key: 'blows',
    label: 'Number of blows',
    symbol: 'N_{\\text{blows}}',
    group: 'Machine, Capacity & Speed',
    kind: 'number',
    min: 1,
    max: 50,
    step: 1,
    default: 4,
    showIf: (v) => machineIs(v, 'hammer'),
  },
  {
    key: 'etaBlow',
    label: 'Blow efficiency (energy into the part)',
    symbol: '\\eta',
    unit: '%',
    group: 'Machine, Capacity & Speed',
    kind: 'number',
    min: 1,
    max: 100,
    default: 80,
    showIf: (v) => machineIs(v, 'hammer'),
  },
  {
    key: 'hEval',
    label: 'Also evaluate at height h (0 = off)',
    symbol: 'h',
    unit: 'mm',
    group: 'Machine, Capacity & Speed',
    kind: 'number',
    min: 0,
    max: 5000,
    default: 0,
    help: 'Force at an intermediate height during the stroke.',
  },
];

function materialProps(v: Values): MaterialPropKey[] {
  return flowIs(v, 'cold') ? ['K', 'n'] : [];
}

function flowTex(p: ForgingParams, st: ForgingState, hSym: string): string {
  const flow = p.flow ?? 'cold';
  const annealed = p.annealH > st.h && p.annealH < p.h0;
  if (flow === 'given') return `Y_f = ${texQ(st.Yf, 'MPa')} \\;\\text{(given at the forging temperature, } n \\approx 0)`;
  if (flow === 'hot_rate') {
    return (
      `\\dot{\\varepsilon} = \\frac{v}{${hSym}} = \\frac{${texNum(endSpeed(p))}}{${texNum(st.h)}} = ${texQ(st.rate, 's^{-1}')}\\\\` +
      `Y_f = C\\dot{\\varepsilon}^m = ${texNum(p.C ?? 0)}\\times ${texNum(st.rate)}^{${texNum(p.m ?? 0)}} = ${texQ(st.Yf, 'MPa')}`
    );
  }
  return (
    (annealed
      ? `\\varepsilon = \\ln\\frac{h_{\\text{anneal}}}{${hSym}} = \\ln\\frac{${texNum(p.annealH)}}{${texNum(st.h)}} = ${texNum(st.epsEffective)} \\;(\\text{total } \\ln\\tfrac{h_0}{${hSym}} = ${texNum(st.epsTotal)})\\\\`
      : `\\varepsilon = \\ln\\frac{h_0}{${hSym}} = \\ln\\frac{${texNum(p.h0)}}{${texNum(st.h)}} = ${texNum(st.epsEffective)}\\\\`) +
    `Y_f = K\\varepsilon^n = ${texNum(p.K)}\\times ${texNum(Math.max(st.epsEffective, 0.002))}^{${texNum(p.n)}} = ${texQ(st.Yf, 'MPa')}`
  );
}

function forceTex(p: ForgingParams, st: ForgingState, hSym: string): string {
  const F = texScaled(scaleForce(st.F));
  const F0 = texScaled(scaleForce(st.F0));
  switch (p.mode) {
    case 'open_cyl':
    case 'heading':
    case 'orbital': {
      const base =
        `\\pi r_0^2 h_0 = \\pi r^2 ${hSym} \\implies r = r_0\\sqrt{\\frac{h_0}{${hSym}}} = ${texNum(p.D0 / 2)}\\sqrt{\\frac{${texNum(p.h0)}}{${texNum(st.h)}}} = ${texQ(st.rOrA, 'mm')}, \\qquad A = \\pi r^2 = ${texQ(st.A, 'mm^2')}\\\\` +
        `1 + \\frac{2\\mu r}{3 ${hSym}} = 1 + \\frac{2\\times ${texNum(p.mu)}\\times ${texNum(st.rOrA)}}{3\\times ${texNum(st.h)}} = ${texNum(1 + (2 * p.mu * st.rOrA) / (3 * st.h))}\\\\`;
      if (p.mode === 'orbital') {
        return base + `F \\approx f_c\\,Y_f\\pi r^2\\left(1 + \\frac{2\\mu r}{3 h}\\right) = ${texNum((p.orbFrac ?? 20) / 100)}\\times ${texNum(st.Yf)}\\times ${texNum(st.A)}\\times ${texNum(1 + (2 * p.mu * st.rOrA) / (3 * st.h))} = ${F}`;
      }
      return base + `F = Y_f\\pi r^2\\left(1 + \\frac{2\\mu r}{3 h}\\right) = ${texNum(st.Yf)}\\times ${texNum(st.A)}\\times ${texNum(1 + (2 * p.mu * st.rOrA) / (3 * st.h))} = ${F}, \\qquad F_{\\mu = 0} = Y_f A = ${F0}`;
    }
    case 'open_rect':
      return (
        `2a_0 h_0 = 2a\\,${hSym} \\implies 2a = ${texNum(p.a0)}\\times\\frac{${texNum(p.h0)}}{${texNum(st.h)}} = ${texQ(2 * st.rOrA, 'mm')}, \\qquad Y_f' = \\frac{2}{\\sqrt{3}}Y_f = ${texQ((2 / Math.sqrt(3)) * st.Yf, 'MPa')}\\\\` +
        `F = Y_f'\\,(2a)\\,w\\left(1 + \\frac{\\mu a}{h}\\right) = ${texNum((2 / Math.sqrt(3)) * st.Yf)}\\times ${texNum(2 * st.rOrA)}\\times ${texNum(p.w)}\\times\\left(1 + \\frac{${texNum(p.mu)}\\times ${texNum(st.rOrA)}}{${texNum(st.h)}}\\right) = ${F}\\\\` +
        `F_{\\mu = 0} = Y_f'\\,(2a)\\,w = ${F0}`
      );
    case 'piercing':
      return `F \\approx 3\\,Y_f A_{\\text{punch}} = 3\\times ${texQ(st.Yf, 'MPa')}\\times ${texQ(st.A, 'mm^2')} = ${F}`;
    default:
      return `F = K_p Y_f A = ${texNum(p.Kp)}\\times ${texQ(st.Yf, 'MPa')}\\times ${texQ(p.Aproj, 'mm^2')} = ${F}`;
  }
}

function compute(v: Values, m: Material): ComputeResult {
  const p = readForging(v, m);
  const fail = (message: string): ComputeResult => ({ ok: false, outputs: [], steps: [], warnings: [{ level: 'error', message }] });
  if (!(p.h0 > p.hf && p.hf > 0)) return fail('Final height h_f must be positive and smaller than the initial height h₀.');
  if (p.mode === 'piercing' && !((p.Dpunch ?? 0) > 0 && (p.Dpunch ?? 0) < p.D0)) return fail('Punch diameter D_p must be smaller than the billet diameter D₀.');
  if (p.flow === 'hot_rate' && !((p.C ?? 0) > 0)) return fail('Enter the strength constant C for the strain-rate model.');

  const end = stateAtHeight(p, p.hf);
  const ramJ = integrate((h) => stateAtHeight(p, h).F, p.hf, p.h0, 200) / 1000;
  // the ram of an orbital forge feels only a part of the full force: the rocking drive does the rest of the work
  const fc = p.mode === 'orbital' ? clamp((p.orbFrac ?? 20) / 100, 0.01, 1) : 1;
  const workJ = ramJ / fc;
  const Fscaled = scaleForce(end.F);
  const Pscaled = scalePower(end.P);
  const Wscaled = scaleEnergy(workJ);
  const warnings: Warning[] = [];
  const steps: Step[] = [];
  const isHot = p.flow !== 'cold';

  steps.push({
    title: `1. ${p.flow === 'cold' ? 'True strain & flow stress at the end of the stroke' : 'Flow stress at the forging temperature'}`,
    tex: flowTex(p, end, 'h_f'),
    note: p.flow === 'cold' ? 'Forging uses the instantaneous flow stress Y_f at the final height (not the average Ȳ).' : undefined,
  });
  steps.push({
    title: `2. ${dieClosing(p.mode) ? 'Forging load at die closure' : p.mode === 'piercing' ? 'Piercing / hubbing load' : 'Volume constancy & forging load at the end of the stroke'}`,
    tex: forceTex(p, end, 'h_f'),
    note: dieClosing(p.mode)
      ? 'The load–stroke chart is schematic (upsetting → cavity filling → flash); only the final value F = K_p Y_f A is calculated.'
      : p.mode === 'piercing'
        ? 'Hubbing/piercing pressure ≈ 3 Y_f on the punch face (textbook estimate, Groover).'
        : p.mode === 'open_rect'
          ? 'Plane strain (width constant): the flow stress is multiplied by 2/√3 ≈ 1.15.'
          : undefined,
  });

  if (usesFriction(p.mode) && end.F0 > 0) {
    warnings.push({
      level: 'info',
      message: `Friction raises the force by ${fmt((end.F / end.F0 - 1) * 100, 3)} % (F = ${fmtScaled(Fscaled)} vs. ${fmtScaled(scaleForce(end.F0))} without friction).`,
    });
  }

  if (p.machine === 'hammer') {
    const Eblow = 0.5 * p.mTup * p.vImpact * p.vImpact;
    const eta = (p.etaBlow ?? 80) / 100;
    const Enet = p.blows * eta * Eblow;
    const reqBlows = Math.ceil(workJ / (eta * Eblow) - 1e-9);
    steps.push({
      title: '3. Hammer blow energy vs. deformation work',
      tex:
        `E_{\\text{blow}} = \\tfrac{1}{2} m v^2 = \\tfrac{1}{2}(${texNum(p.mTup)})(${texNum(p.vImpact)})^2 = ${texScaled(scaleEnergy(Eblow))}\\\\` +
        `W = \\int_{h_f}^{h_0} F\\,dh = ${texScaled(Wscaled)}, \\qquad N\\eta E_{\\text{blow}} = ${p.blows}\\times ${texNum(eta)}\\times ${texNum(Eblow)} = ${texScaled(scaleEnergy(Enet))}\\\\` +
        `P_{\\text{end}} = F v = ${texScaled(Pscaled)}\\;\\text{(only for milliseconds, supplied by the ram's kinetic energy)}`,
    });
    warnings.push(
      Enet < workJ
        ? { level: 'warn', message: `Not enough blow energy: ${p.blows} blows deliver ${fmtScaled(scaleEnergy(Enet))} < required ${fmtScaled(Wscaled)}. At least ${reqBlows} blows (or a heavier ram / higher speed) are needed.` }
        : { level: 'info', message: `Hammer energy OK: ${p.blows} blows deliver ${fmtScaled(scaleEnergy(Enet))} ≥ required ${fmtScaled(Wscaled)} (minimum ${reqBlows} blows).` },
    );
  } else {
    steps.push({
      title: '3. Deformation work & power at the end of the stroke',
      tex:
        (fc < 1
          ? `W = \\frac{1}{f_c}\\int_{h_f}^{h_0} F\\,dh = \\frac{1}{${texNum(fc)}}\\times ${texScaled(scaleEnergy(ramJ))} = ${texScaled(Wscaled)}, \\qquad `
          : `W = \\int_{h_f}^{h_0} F\\,dh = ${texScaled(Wscaled)}, \\qquad `) +
        `P = F v = ${texNum(end.F)}\\,\\text{N}\\times ${texNum(p.vRam / 1000)}\\,\\text{m/s} = ${texScaled(Pscaled)}`,
      note: fc < 1 ? 'The ram does only the share f_c of the work; the drive that rocks the die does the rest. P is the power of the ram.' : undefined,
    });
  }

  const outputs: OutputValue[] = [
    ...(p.flow === 'cold' ? [{ key: 'eps', label: 'True strain at h_f', symbol: '\\varepsilon', value: end.epsEffective }] : []),
    ...(p.flow === 'hot_rate' ? [{ key: 'rate', label: 'Strain rate at h_f', symbol: '\\dot{\\varepsilon}', value: end.rate, unit: 's⁻¹' }] : []),
    { key: 'Yf', label: 'Flow stress at h_f', symbol: 'Y_f', value: end.Yf, unit: 'MPa', primary: true },
    ...(cylLike(p.mode) ? [{ key: 'Df', label: 'Final diameter', symbol: 'D_f', value: end.rOrA * 2, unit: 'mm' }] : []),
    ...(p.mode === 'open_rect' ? [{ key: 'len', label: 'Final length', symbol: '2a_f', value: end.rOrA * 2, unit: 'mm' }] : []),
    { key: 'A', label: 'Contact / projected area', symbol: 'A', value: end.A, unit: 'mm²' },
    { key: 'F', label: 'Forging force (end of stroke)', symbol: 'F_{\\max}', value: Fscaled.value, unit: Fscaled.unit, primary: true },
    ...(usesFriction(p.mode)
      ? [{ key: 'F0', label: 'Force without friction', symbol: 'F_{\\mu=0}', value: scaleForce(end.F0).value, unit: scaleForce(end.F0).unit }]
      : []),
    ...(usesFriction(p.mode) ? [{ key: 'pPeak', label: 'Peak (centre) die pressure', symbol: 'p_{\\max}', value: end.pPeak, unit: 'MPa' }] : []),
    { key: 'W', label: 'Deformation work', symbol: 'W', value: Wscaled.value, unit: Wscaled.unit },
    { key: 'P', label: 'Power at end of stroke', symbol: 'P', value: Pscaled.value, unit: Pscaled.unit, primary: p.machine !== 'hammer' },
  ];
  if (p.machine === 'hammer') {
    const Eb = scaleEnergy(0.5 * p.mTup * p.vImpact * p.vImpact);
    outputs.push({ key: 'Eblow', label: 'Energy per blow', symbol: 'E_{\\text{blow}}', value: Eb.value, unit: Eb.unit, primary: true });
  }

  // Press capacity → smallest height in one stroke
  if (p.machine !== 'hammer' && (p.pressCap ?? 0) > 0) {
    const cap = (p.pressCap as number) * 1e6;
    if (end.F > cap) {
      warnings.push({ level: 'warn', message: `Required force ${fmtScaled(Fscaled)} exceeds the press capacity ${fmt(p.pressCap as number, 4)} MN.` });
    } else {
      warnings.push({ level: 'info', message: `Press OK: ${fmtScaled(Fscaled)} ≤ ${fmt(p.pressCap as number, 4)} MN (${fmt((end.F / cap) * 100, 3)} % of capacity).` });
    }
    if (!dieClosing(p.mode)) {
      const hMin = bisect((h) => stateAtHeight(p, h).F - cap, p.h0 * 1e-4, p.h0 * (1 - 1e-9));
      if (Number.isFinite(hMin)) {
        outputs.push({ key: 'hmin', label: 'Smallest height on this press', symbol: 'h_{\\min}', value: hMin, unit: 'mm' });
        steps.push({
          title: 'Press capacity: smallest height in one stroke',
          tex: `F(h_{\\min}) = F_{\\text{cap}} = ${texQ(p.pressCap as number, 'MN')} \\implies h_{\\min} = ${texQ(hMin, 'mm')}`,
          note: 'Solved numerically (bisection) with the same force formula.',
        });
        if (end.F > cap) warnings.push({ level: 'info', message: `With this press the part can be forged down to h ≈ ${fmt(hMin, 4)} mm in one stroke.` });
      }
    }
  }
  // Power rating → largest ram speed
  if (p.machine !== 'hammer' && (p.powerCap ?? 0) > 0) {
    const vmax = ((p.powerCap as number) * 1000) / end.F; // m/s
    outputs.push({ key: 'vmax', label: 'Max ram speed (power rating)', symbol: 'v_{\\max}', value: vmax * 1000, unit: 'mm/s' });
    steps.push({
      title: 'Power rating: largest ram speed',
      tex: `v_{\\max} = \\frac{P_{\\text{cap}}}{F_{\\max}} = \\frac{${texNum((p.powerCap as number) * 1000)}}{${texNum(end.F)}} = ${texQ(vmax, 'm/s')} = ${texQ(vmax * 1000, 'mm/s')}`,
      note: p.flow === 'hot_rate' ? 'With the strain-rate model the force itself depends on v; this estimate uses the force at the entered speed.' : undefined,
    });
    if (p.vRam / 1000 > vmax * (1 + 1e-9)) {
      warnings.push({ level: 'warn', message: `Power ${fmtScaled(Pscaled)} exceeds the rating ${fmt(p.powerCap as number, 4)} kW: reduce the ram speed to ≤ ${fmt(vmax * 1000, 4)} mm/s.` });
    }
  }
  // Intermediate height
  if ((p.hEval ?? 0) > 0) {
    if ((p.hEval as number) >= p.hf && (p.hEval as number) <= p.h0) {
      const st = stateAtHeight(p, p.hEval as number);
      const Fh = scaleForce(st.F);
      outputs.push({ key: 'Fh', label: `Force at h = ${fmt(p.hEval as number, 4)} mm`, symbol: 'F(h)', value: Fh.value, unit: Fh.unit });
      steps.push({
        title: `Intermediate height h = ${fmt(p.hEval as number, 4)} mm`,
        tex: `${flowTex(p, st, 'h')}\\\\${forceTex(p, st, 'h')}`,
      });
    } else {
      warnings.push({ level: 'info', message: `Evaluation height must lie between h_f = ${p.hf} and h₀ = ${p.h0} mm.` });
    }
  }

  if (p.h0 / (cylLike(p.mode) ? p.D0 : 1) > 3 && cylLike(p.mode)) {
    warnings.push({ level: 'warn', message: `Slender billet (h₀/D₀ = ${fmt(p.h0 / p.D0, 3)} > 3): it may buckle instead of upsetting.` });
  }
  if (isHot && p.annealH > 0) {
    warnings.push({ level: 'info', message: 'Intermediate annealing is ignored for hot forging (no strain hardening).' });
  }

  return { ok: true, outputs, steps, warnings };
}

function charts(v: Values, m: Material): ChartSpec[] {
  const p = readForging(v, m);
  if (!(p.h0 > p.hf && p.hf > 0)) return [];
  if (p.mode === 'piercing' && !((p.Dpunch ?? 0) > 0 && (p.Dpunch ?? 0) < p.D0)) return [];
  const dhs = linspace(0, p.h0 - p.hf, 90);
  const fPts: [number, number][] = dhs.map((dh) => [dh, stateAtHeight(p, p.h0 - dh).F / 1e6]);
  const series: ChartSpec['series'] = [
    { label: dieClosing(p.mode) ? `Impression die (K_p = ${p.Kp}, schematic)` : `With friction (μ = ${p.mu})`, points: fPts },
  ];
  if (usesFriction(p.mode) && p.mu > 0) {
    series.push({ label: 'Without friction (μ = 0)', points: dhs.map((dh) => [dh, stateAtHeight(p, p.h0 - dh).F0 / 1e6]), dashed: true });
  }
  if (p.machine !== 'hammer' && (p.pressCap ?? 0) > 0) {
    series.push({ label: 'Press capacity', points: [[0, p.pressCap as number], [p.h0 - p.hf, p.pressCap as number]], dashed: true });
  }

  const out: ChartSpec[] = [
    {
      id: 'forging-force-dh',
      title: dieClosing(p.mode) ? 'Impression-Die Load–Stroke Curve' : 'Forging Force vs. Height Reduction Δh = h₀ − h',
      xLabel: 'Height reduction Δh (mm)',
      yLabel: 'Force F (MN)',
      series,
      cursor: (prog) => p.h0 - machineKinematics(p, prog).hWork,
    },
  ];

  if (usesFriction(p.mode)) {
    const end = stateAtHeight(p, p.hf);
    const Rmax = end.rOrA;
    const xs = linspace(-Rmax, Rmax, 81);
    const Ybase = p.mode === 'open_rect' ? (2 / Math.sqrt(3)) * end.Yf : end.Yf;
    const hill: [number, number][] = xs.map((x) => [x, Ybase * finiteExp((2 * p.mu * (Rmax - Math.abs(x))) / p.hf)]);
    out.push({
      id: 'forging-friction-hill',
      title: 'Friction Hill: Die Pressure Across the Part at h_f',
      xLabel: p.mode === 'open_rect' ? 'Position x from the centre (mm)' : 'Radial position r (mm)',
      yLabel: 'Die pressure p (MPa)',
      series: [
        { label: 'p(x) = Y e^{2μ(a − |x|)/h} (sliding friction)', points: hill },
        { label: p.mode === 'open_rect' ? "Frictionless Y_f' (plane strain)" : 'Frictionless Y_f', points: xs.map((x) => [x, Ybase]), dashed: true },
      ],
      marker: [0, hill[40][1]],
    });
  }
  return out;
}

/** Everything the 2D drawing and the 3D scene need of one state. */
function forgeInput(p: ForgingParams, progress: number, curve: [number, number][], strain: boolean): ForgeDrawInput {
  const kin = machineKinematics(p, progress);
  const sc = forgingScene(p);
  return {
    p,
    sc,
    kin,
    st: stateAtHeight(p, kin.hWork),
    stEnd: stateAtHeight(p, p.hf),
    f: forgingFrame(p, sc, kin.hWork, kin.liftMm, progress, kin.inContact),
    fEnd: forgingFrame(p, sc, p.hf, 0, progress, true),
    top0: forgingFrame(p, sc, p.h0, machineKinematics(p, 0).liftMm, 0, false).toolTop,
    curve,
    progress,
    strain,
    hot: p.flow !== 'cold',
  };
}

function ForgingView({ values, material, progress, result }: ViewProps) {
  const [strain, setStrain] = useState(false);
  const p = readForging(values, material);
  const curve = useMemo(() => {
    if (!result.ok) return [];
    const q = readForging(values, material);
    return linspace(0, 1, 61).map((u): [number, number] => [u, stateAtHeight(q, lerp(q.h0, q.hf, u)).F]);
  }, [values, material, result.ok]);
  if (!result.ok) return <div className="view-empty">{tr('Set h_f < h₀ to run the forging simulation.')}</div>;
  const input = forgeInput(p, progress, curve, strain);
  const { kin, st, hot } = input;
  const d = forgingDrawing(input);
  return (
    <div className="proc-view">
      <Sheet W={FORGE_W} H={FORGE_H} view={d.view} scale={d.scale} pal={getMetalPalette(material, false)} shapes={d.shapes} label={`Forging (${p.machine}, ${p.mode})${hot ? '' : ` of ${material.name}`} at height h=${fmt(kin.hWork, 3)} mm`} />
      {d.stages && <StageStrip stages={d.stages} progress={progress} />}
      <Hud items={hot ? d.hud : [['Material', material.name], ...d.hud]} />
      <ContourBar show={strain} onToggle={() => setStrain((v) => !v)} name="mean true strain" current={`ε = ln(h₀/h) = ${fmt(st.epsTotal, 3)}`} max={forgingScale(stateAtHeight(p, p.hf))} />
    </div>
  );
}

export const forgingModule: ProcessModule = {
  id: 'forging',
  name: 'Forging (Open-Die, Impression-Die, Heading, Piercing & Orbital)',
  category: 'bulk',
  chapter: 'Bulk Deformation',
  summary:
    'True strain ε = ln(h₀/h) and flow stress Y_f = Kεⁿ (cold), Y_f = Cε̇ᵐ with ε̇ = v/h, or a given hot flow stress; open-die upsetting ' +
    'F = Y_f πr²(1 + 2μr/3h), plane-strain forging F = (2/√3)Y_f(2a)w(1 + μa/h), impression-die forging F = K_p Y_f A, intermediate annealing, ' +
    'friction hill, deformation work, power P = F·v, press capacity (smallest reachable height), power rating (largest ram speed) and hammer ' +
    'blow energy, animated for hydraulic presses, crank presses and hammers. Roll forging is a rolling operation — use the Rolling module.',
  inputs,
  materialProps,
  defaultMaterial: 'al6061o',
  starts: {
    open_rect: { values: { powerCap: 15 } },
    closed: { values: { pressCap: 10, powerCap: 100, mTup: 2000 } },
    flashless: { values: { Kp: 4, pressCap: 10, powerCap: 100, mTup: 2000 } },
  },
  compute,
  duration: (v, m) => {
    const p = readForging(v, m);
    if (p.machine === 'hammer') return p.blows * 0.45;
    if (p.machine === 'crank') return ((210 / 360) * 60) / p.spm; // θ = 25° → 235°
    return (p.h0 - p.hf) / p.vRam;
  },
  charts,
  frame: (v, m, progress) => {
    const p = readForging(v, m);
    const kin = machineKinematics(p, progress);
    const f = forgingFrame(p, forgingScene(p), kin.hWork, kin.liftMm, progress, kin.inContact);
    return forgingProbe(p, f, kin.inContact ? 'contact' : 'clear');
  },
  solid: (v, m, progress, opts) => {
    const p = readForging(v, m);
    const start = machineKinematics(p, 0);
    const f0 = forgingFrame(p, forgingScene(p), start.hWork, start.liftMm, 0, start.inContact);
    // the load–stroke curve only belongs to the 2D sheet
    return forgingSolid(forgeInput(p, progress, [[0, 0], [1, stateAtHeight(p, p.hf).F]], opts.strain), f0, opts);
  },
  View: ForgingView,
};
