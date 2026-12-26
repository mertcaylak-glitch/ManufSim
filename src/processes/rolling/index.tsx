import { useState } from 'react';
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
import { fmt, fmtScaled, scaleForce, scalePower, scaleTorque, texNum, texQ, texScaled } from '../../core/format';
import { getMetalPalette } from '../../core/colormap';
import { DEG, linspace } from '../../core/numeric';
import { num, str } from '../../core/values';
import type { Material, MaterialPropKey } from '../../materials/materials';
import { ContourBar } from '../../components/svg/ContourBar';
import { Hud, Sheet } from '../../components/svg/SceneView';
import { W as ROLL_W, rollingDrawing } from './draw';
import { rollingSolid } from './solid';
import { tandemSchedule, rollingProbe } from './scene';
import { tr } from '../../i18n';

/**
 * Flat rolling (Kalpakjian Ch. 6).
 *   Δh = h0 − hf ≤ Δh_max = μ²R,  α ≈ √(Δh/R) ≤ α_max = tan⁻¹μ,  L = √(RΔh),  h_av = (h0 + hf)/2
 *   Ȳ = Kεⁿ/(n+1),  Ȳ' = (2/√3)Ȳ
 *   Case 1 (friction neglected, rough)  p_av = (Y1 + Y2)/2
 *   Case 2 (low friction)               p_av = Ȳ'
 *   Case 3 (high friction)              p_av = Ȳ'(1 + μL / 2h_av)
 *   F = L w p_av, T = F L/2 per roll, P = T ω per roll, total = 2 P = 2πFLN/60 000 kW
 *   Neutral point from the Kalpakjian slab solution: Hn = ½[H0 − (1/μ) ln(h0/hf)].
 */

export type RollingModel = 'high_fric' | 'low_fric' | 'rough_avg' | 'groover';
export type RollingProcessType = 'flat_2high' | 'flat_4high' | 'cluster' | 'tandem' | 'shape' | 'ring' | 'thread' | 'piercing';

const MODELS: RollingModel[] = ['rough_avg', 'low_fric', 'high_fric', 'groover'];
const TYPES: RollingProcessType[] = ['flat_2high', 'flat_4high', 'cluster', 'tandem', 'shape', 'ring', 'thread', 'piercing'];

const STAND_KEYS = [1, 2, 3, 4, 5, 6, 7].map((i) => `hs${i}`);

export interface RollingParams {
  rollType?: RollingProcessType;
  model?: RollingModel;
  temp?: 'cold' | 'hot';
  Yhot?: number;
  h0: number;
  hf: number;
  w: number;
  R: number;
  N: number;
  mu: number;
  nStands?: number;
  /** tandem: thickness after stands 1 … n−1 (mm), 0 = equal reduction */
  hStands?: number[];
  /** true strain of earlier passes without annealing (tandem) */
  epsPrior?: number;
  /** measured exit speed (m/s); undefined/0 = estimate from the neutral point */
  vf?: number;
  Fcap?: number; // MN
  Pcap?: number; // kW, total for both rolls
  K: number;
  n: number;
  /** initial yield strength Y1 (Case 1) */
  Y: number;
}

export function readRolling(v: Values, m: Material): RollingParams {
  const rt = str(v, 'rollType');
  const md = str(v, 'model');
  return {
    rollType: (TYPES as string[]).includes(rt) ? (rt as RollingProcessType) : 'flat_2high',
    model: (MODELS as string[]).includes(md) ? (md as RollingModel) : 'high_fric',
    temp: str(v, 'temp') === 'hot' ? 'hot' : 'cold',
    Yhot: num(v, 'Yhot'),
    h0: num(v, 'h0'),
    hf: num(v, 'hf'),
    w: num(v, 'w'),
    R: num(v, 'R'),
    N: num(v, 'N'),
    mu: num(v, 'mu'),
    nStands: Math.max(2, Math.round(num(v, 'nStands') || 4)),
    hStands: rt === 'tandem' ? STAND_KEYS.map((key) => num(v, key) || 0) : undefined,
    vf: num(v, 'vfMeas') || undefined,
    Fcap: num(v, 'Fcap') || 0,
    Pcap: num(v, 'Pcap') || 0,
    K: m.K,
    n: m.n,
    Y: m.Y,
  };
}

export interface RollingSolution {
  dh: number;
  dhMax: number;
  alphaRad: number;
  alphaDeg: number;
  alphaMaxDeg: number;
  muMin: number;
  Rmin: number;
  passesMin: number;
  L: number;
  hav: number;
  eps: number;
  Ybar: number;
  YbarPrime: number;
  Y1: number;
  YfExit: number;
  pav: number;
  pPeak: number;
  H0: number;
  Hn: number;
  phiN: number;
  hn: number;
  /** neutral point measured from the entry plane along the arc, mm */
  xn: number;
  neutralOk: boolean;
  F: number;
  /** N·mm per roll */
  TperRoll: number;
  omega: number;
  PperRoll: number;
  Ptotal: number;
  vr: number;
  v0: number;
  vf: number;
  vfMeasured: boolean;
  forwardSlip: number;
}

/** Mean roll pressure for one of the three cases. */
export function meanPressure(model: RollingModel, s: Pick<RollingSolution, 'Y1' | 'YfExit' | 'YbarPrime' | 'Ybar' | 'L' | 'hav'>, mu: number): number {
  switch (model) {
    case 'rough_avg':
      return 0.5 * (s.Y1 + s.YfExit);
    case 'low_fric':
      return s.YbarPrime;
    case 'groover':
      return s.Ybar;
    default:
      return s.YbarPrime * (1 + (mu * s.L) / (2 * s.hav));
  }
}

const Hfun = (R: number, hf: number, phi: number) => 2 * Math.sqrt(R / hf) * Math.atan(Math.sqrt(R / hf) * phi);

export function solveRolling(p: RollingParams, hf = p.hf): RollingSolution {
  const dh = p.h0 - hf;
  const dhMax = p.mu * p.mu * p.R;
  const L = Math.sqrt(p.R * dh);
  const hav = 0.5 * (p.h0 + hf);
  const alphaRad = Math.sqrt(dh / p.R);
  const eps = Math.log(p.h0 / hf);
  const hot = p.temp === 'hot';
  const e0 = p.epsPrior ?? 0;
  const Ybar = hot ? (p.Yhot ?? 0) : eps > 0 ? (p.K * (Math.pow(e0 + eps, p.n + 1) - Math.pow(e0, p.n + 1))) / ((p.n + 1) * eps) : 0;
  const YbarPrime = (2 / Math.sqrt(3)) * Ybar;
  const YfExit = hot ? (p.Yhot ?? 0) : eps > 0 ? p.K * Math.pow(e0 + eps, p.n) : p.Y;
  const Y1 = hot ? (p.Yhot ?? 0) : e0 > 0 ? p.K * Math.pow(e0, p.n) : p.Y;

  const base = { Y1, YfExit, YbarPrime, Ybar, L, hav };
  const pav = meanPressure(p.model ?? 'high_fric', base, p.mu);

  // Neutral point (Kalpakjian): Hn = ½[H0 − (1/μ) ln(h0/hf)], φn = √(hf/R) tan(Hn/2 · √(hf/R)).
  const H0 = Hfun(p.R, hf, alphaRad);
  const Hn = 0.5 * (H0 - Math.log(p.h0 / hf) / Math.max(1e-9, p.mu));
  const neutralOk = Hn > 0;
  const phiN = neutralOk ? Math.sqrt(hf / p.R) * Math.tan((Hn / 2) * Math.sqrt(hf / p.R)) : 0;
  const hn = hf + p.R * phiN * phiN;
  const xn = p.R * (alphaRad - phiN);
  const pPeak = YbarPrime * (hn / hf) * Math.exp(p.mu * Hn);

  const F = L * p.w * pav;
  const TperRoll = (F * L) / 2;
  const omega = (2 * Math.PI * p.N) / 60;
  const PperRoll = (TperRoll / 1000) * omega;
  const Ptotal = 2 * PperRoll;
  const vr = omega * (p.R / 1000);
  const vfMeasured = p.vf !== undefined && p.vf > 0;
  const vf = vfMeasured ? (p.vf as number) : vr * (hn / hf);
  const v0 = vf * (hf / p.h0);
  const forwardSlip = vr > 0 ? (vf - vr) / vr : 0;

  return {
    dh,
    dhMax,
    alphaRad,
    alphaDeg: alphaRad / DEG,
    alphaMaxDeg: Math.atan(p.mu) / DEG,
    muMin: Math.sqrt(dh / p.R),
    Rmin: dh / (p.mu * p.mu),
    passesMin: Math.max(1, Math.ceil(dh / dhMax - 1e-9)),
    L,
    hav,
    eps,
    Ybar,
    YbarPrime,
    Y1,
    YfExit,
    pav,
    pPeak,
    H0,
    Hn,
    phiN,
    hn,
    xn,
    neutralOk,
    F,
    TperRoll,
    omega,
    PperRoll,
    Ptotal,
    vr,
    v0,
    vf,
    vfMeasured,
    forwardSlip,
  };
}

export interface StandPass {
  hIn: number;
  hOut: number;
  sol: RollingSolution;
  /** Roll speed (rpm) that keeps h·v constant, strip exit speed (m/s) and power of both rolls (W). */
  N: number;
  v: number;
  P: number;
}

/** Every stand of a tandem mill as its own pass: the strip is not annealed between them, N is the roll speed of stand 1. */
export function solveTandem(p: RollingParams): StandPass[] {
  const h = tandemSchedule(p);
  let v0 = 0;
  return h.slice(1).map((hOut, i) => {
    const hIn = h[i];
    const sol = solveRolling({ ...p, h0: hIn, hf: hOut, epsPrior: Math.log(p.h0 / hIn), vf: undefined });
    if (i === 0) v0 = sol.v0;
    const v = (v0 * p.h0) / hOut;
    const speed = v / sol.vf; // against the pass solved with N rpm
    return { hIn, hOut, sol, N: p.N * speed, v, P: sol.Ptotal * speed };
  });
}

/** Solution that the drawings use: for a tandem mill the speeds are those of stand 1, strains those of the whole mill. */
export function solveView(p: RollingParams): RollingSolution {
  const sol = solveRolling(p);
  return p.rollType === 'tandem' ? { ...sol, v0: solveTandem(p)[0].sol.v0 } : sol;
}

/** Kalpakjian friction-hill pressure at angle φ (0 = exit, α = entry), constant Ȳ'. */
function hillPressure(p: RollingParams, s: RollingSolution, phi: number): number {
  const h = p.hf + p.R * phi * phi;
  const H = Hfun(p.R, p.hf, phi);
  const entry = s.YbarPrime * (h / p.h0) * Math.exp(p.mu * (s.H0 - H));
  const exit = s.YbarPrime * (h / p.hf) * Math.exp(p.mu * H);
  return Math.min(entry, exit);
}

const MODEL_LABEL: Record<RollingModel, string> = {
  rough_avg: 'Case 1 · friction neglected (rough): p_av = (Y₁ + Y₂)/2',
  low_fric: "Case 2 · low friction: p_av = Ȳ'",
  high_fric: "Case 3 · high friction: p_av = Ȳ'(1 + μL/2h_av)",
  groover: 'Textbook (Groover) form: p_av = Ȳ (no plane-strain factor)',
};
const MODEL_TEX: Record<RollingModel, string> = {
  rough_avg: '\\text{Case 1}',
  low_fric: '\\text{Case 2}',
  high_fric: '\\text{Case 3}',
  groover: '\\text{Groover}',
};

const inputs: InputField[] = [
  {
    key: 'rollType',
    label: 'Rolling process & mill type',
    group: 'Process & Mill Configuration',
    kind: 'select',
    default: 'flat_2high',
    options: [
      { value: 'flat_2high', label: 'Flat rolling — two-high mill' },
      { value: 'flat_4high', label: 'Flat rolling — four-high mill (small work rolls + backup rolls)' },
      { value: 'cluster', label: 'Flat rolling — cluster (Sendzimir) mill' },
      { value: 'tandem', label: 'Tandem rolling — multi-stand continuous mill' },
      { value: 'shape', label: 'Shape rolling (I-beam groove pass) — flat-rolling estimate' },
      { value: 'ring', label: 'Ring rolling — flat-rolling estimate of the wall pass' },
      { value: 'thread', label: 'Thread rolling — kinematic illustration' },
      { value: 'piercing', label: 'Rotary tube piercing (Mannesmann) — kinematic illustration' },
    ],
  },
  {
    key: 'nStands',
    label: 'Number of rolling stands',
    symbol: 'n_{\\text{stands}}',
    group: 'Process & Mill Configuration',
    kind: 'number',
    min: 2,
    max: 8,
    step: 1,
    default: 4,
    showIf: (v) => str(v, 'rollType') === 'tandem',
  },
  {
    key: 'model',
    label: 'Roll-pressure formulation',
    group: 'Process & Mill Configuration',
    kind: 'select',
    default: 'high_fric',
    help: 'The steps also compare all cases.',
    options: [
      { value: 'rough_avg', label: 'Case 1 · friction neglected (rough): p_av = (Y₁ + Y₂)/2' },
      { value: 'low_fric', label: "Case 2 · low friction: p_av = Ȳ'" },
      { value: 'high_fric', label: "Case 3 · high friction: p_av = Ȳ'(1 + μL/2h_av)" },
      { value: 'groover', label: 'Textbook (Groover): p_av = Ȳ, no plane-strain factor' },
    ],
  },
  {
    key: 'temp',
    label: 'Rolling temperature',
    group: 'Process & Mill Configuration',
    kind: 'select',
    default: 'cold',
    options: [
      { value: 'cold', label: 'Cold rolling — flow curve K, n (Y₁ = material yield strength)' },
      { value: 'hot', label: 'Hot rolling — constant flow stress Y (n ≈ 0)' },
    ],
  },
  {
    key: 'Yhot',
    label: 'Flow stress at rolling temperature',
    symbol: 'Y',
    unit: 'MPa',
    group: 'Process & Mill Configuration',
    kind: 'number',
    min: 0.1,
    max: 2000,
    default: 90,
    showIf: (v) => str(v, 'temp') === 'hot',
  },
  {
    key: 'h0',
    label: 'Initial thickness',
    symbol: 'h_0',
    unit: 'mm',
    group: 'Strip & Roll Geometry',
    kind: 'number',
    min: 0.01,
    max: 1000,
    default: 25,
  },
  ...STAND_KEYS.map(
    (key, i): InputField => ({
      key,
      label: `Thickness after stand ${i + 1} (0 = equal reduction)`,
      symbol: `h_${i + 1}`,
      unit: 'mm',
      group: 'Strip & Roll Geometry',
      kind: 'number',
      min: 0,
      max: 1000,
      default: 0,
      ...(i === 0 ? { help: 'Count the stands in the rolling direction. The last stand rolls to the final thickness h_f.' } : {}),
      showIf: (v) => str(v, 'rollType') === 'tandem' && num(v, 'nStands') > i + 1,
    }),
  ),
  {
    key: 'hf',
    label: 'Final thickness',
    symbol: 'h_f',
    unit: 'mm',
    group: 'Strip & Roll Geometry',
    kind: 'number',
    min: 0.005,
    max: 999,
    default: 20,
  },
  {
    key: 'w',
    label: 'Strip width (ring: axial height)',
    symbol: 'w',
    unit: 'mm',
    group: 'Strip & Roll Geometry',
    kind: 'number',
    min: 0.1,
    max: 10000,
    default: 350,
  },
  {
    key: 'R',
    label: 'Work-roll radius',
    symbol: 'R',
    unit: 'mm',
    group: 'Strip & Roll Geometry',
    kind: 'number',
    min: 1,
    max: 3000,
    default: 300,
  },
  {
    key: 'mu',
    label: 'Roll–strip friction coefficient',
    symbol: '\\mu',
    group: 'Friction, Speed & Mill Limits',
    kind: 'number',
    min: 0.005,
    max: 1,
    default: 0.15,
    help: 'Cold rolling ≈ 0.02–0.3, hot rolling ≈ 0.3–0.7.',
  },
  {
    key: 'N',
    label: 'Roll speed',
    symbol: 'N',
    unit: 'rpm',
    group: 'Friction, Speed & Mill Limits',
    kind: 'number',
    min: 0.01,
    max: 5000,
    default: 100,
  },
  {
    key: 'vfMeas',
    label: 'Measured strip exit speed (0 = estimate)',
    symbol: 'V_f',
    unit: 'm/s',
    group: 'Friction, Speed & Mill Limits',
    kind: 'number',
    min: 0,
    max: 200,
    default: 0,
    help: 'If known, forward slip = (V_f − V_r)/V_r is computed from it; otherwise V_f is estimated from the neutral point.',
  },
  {
    key: 'Fcap',
    label: 'Max roll-separating force (0 = not checked)',
    symbol: 'F_{\\text{cap}}',
    unit: 'MN',
    group: 'Friction, Speed & Mill Limits',
    kind: 'number',
    min: 0,
    max: 1000,
    default: 0,
  },
  {
    key: 'Pcap',
    label: 'Motor power, both rolls (0 = not checked)',
    symbol: 'P_{\\text{cap}}',
    unit: 'kW',
    group: 'Friction, Speed & Mill Limits',
    kind: 'number',
    min: 0,
    max: 1e6,
    default: 0,
  },
];

function materialProps(v: Values): MaterialPropKey[] {
  return str(v, 'temp') === 'hot' ? [] : ['K', 'n', 'Y'];
}

/** Tandem mill: drafts, forces and speeds stand by stand. */
function computeTandem(p: RollingParams): ComputeResult {
  const h = tandemSchedule(p);
  const bad = h.findIndex((q, i) => i > 0 && !(q < h[i - 1]));
  if (bad > 0) return { ok: false, outputs: [], steps: [], warnings: [{ level: 'error', message: `The thickness must fall from stand to stand: stand ${bad} would roll ${fmt(h[bad - 1], 4)} mm to ${fmt(h[bad], 4)} mm.` }] };
  const passes = solveTandem(p);
  const hot = p.temp === 'hot';
  const model = p.model ?? 'high_fric';
  const given = (p.hStands ?? []).slice(0, passes.length - 1).some((q) => q > 0);
  const warnings: Warning[] = [];
  const Fmax = passes.reduce((a, q) => (q.sol.F > a.sol.F ? q : a));
  const iMax = passes.indexOf(Fmax) + 1;
  const Ptot = passes.reduce((a, q) => a + q.P, 0);
  const rows = (f: (q: StandPass, i: number) => string) => passes.map((q, i) => `\\text{Stand ${i + 1}: } ${f(q, i + 1)}`).join('\\\\');
  const steps: Step[] = [
    {
      title: `1. Draft and reduction in each stand (${given ? 'given thicknesses' : 'equal reduction per stand'})`,
      tex: rows((q) => `\\Delta h = ${texNum(q.hIn)} - ${texNum(q.hOut)} = ${texQ(q.sol.dh, 'mm')}, \\qquad r = \\frac{\\Delta h}{h_{\\text{in}}} = ${texQ((q.sol.dh / q.hIn) * 100, '\\%')}`),
      note: `Bite limit of every stand: Δh_max = μ²R = ${fmt(passes[0].sol.dhMax, 4)} mm.`,
    },
    {
      title: '2. Strip speeds (continuity) and roll speeds',
      tex: `h_0 v_0 = h_1 v_1 = \\dots = h_f v_f, \\qquad v_0 = ${texQ(passes[0].sol.v0, 'm/s')}\\\\` + rows((q, i) => `v_{${i}} = v_0\\frac{h_0}{h_{${i}}} = ${texQ(q.v, 'm/s')}, \\qquad N_{${i}} = ${texQ(q.N, 'rpm')}`),
      note: 'N is entered for stand 1; the rolls of every later stand must run faster, otherwise the strip loops or tears.',
    },
    {
      title: hot ? '3. Average flow stress (hot, no strain hardening)' : '3. Average flow stress: the strain adds up, there is no annealing between the stands',
      tex: hot
        ? `\\bar{Y} = ${texQ(passes[0].sol.Ybar, 'MPa')}, \\qquad \\bar{Y}' = \\frac{2}{\\sqrt{3}}\\bar{Y} = ${texQ(passes[0].sol.YbarPrime, 'MPa')}`
        : `\\bar{Y} = \\frac{K\\left(\\varepsilon_{\\text{out}}^{n+1} - \\varepsilon_{\\text{in}}^{n+1}\\right)}{(n+1)(\\varepsilon_{\\text{out}} - \\varepsilon_{\\text{in}})}, \\qquad \\varepsilon = \\ln\\frac{h_0}{h}, \\qquad \\bar{Y}' = \\frac{2}{\\sqrt{3}}\\bar{Y}\\\\` +
          rows((q) => `\\varepsilon = ${texNum(Math.log(p.h0 / q.hIn))} \\to ${texNum(Math.log(p.h0 / q.hOut))}, \\qquad \\bar{Y}' = ${texQ(q.sol.YbarPrime, 'MPa')}`),
      note: hot ? undefined : 'Stand 1 starts from the annealed strip, so its formula reduces to Kεⁿ/(n + 1).',
    },
    {
      title: `4. Roll force and power of each stand — ${MODEL_LABEL[model]}`,
      tex: `F = L w p_{\\text{av}}, \\qquad L = \\sqrt{R\\,\\Delta h}, \\qquad P = \\frac{2\\pi F L N}{60\\,000}\\\\` + rows((q) => `L = ${texQ(q.sol.L, 'mm')}, \\qquad F = ${texScaled(scaleForce(q.sol.F))}, \\qquad P = ${texScaled(scalePower(q.P))}`),
      note: 'P is the power of both rolls of the stand.',
    },
  ];
  const late = passes.map((q, i) => ({ q, i: i + 1 })).filter(({ q }) => q.sol.dh > q.sol.dhMax * (1 + 1e-9));
  if (late.length) warnings.push({ level: 'warn', message: `The draft of stand ${late.map(({ i }) => i).join(', ')} exceeds the bite limit μ²R = ${fmt(passes[0].sol.dhMax, 4)} mm: the rolls will not draw the strip in.` });
  else warnings.push({ level: 'info', message: `All ${passes.length} stands satisfy the bite limit Δh ≤ μ²R = ${fmt(passes[0].sol.dhMax, 4)} mm.` });
  const cap = (p.Fcap ?? 0) * 1e6;
  if (cap > 0)
    warnings.push(
      Fmax.sol.F > cap
        ? { level: 'warn', message: `Stand ${iMax}: roll force ${fmtScaled(scaleForce(Fmax.sol.F))} exceeds the mill limit ${fmt(p.Fcap as number, 4)} MN: move reduction to another stand.` }
        : { level: 'info', message: `Roll force OK: at most ${fmtScaled(scaleForce(Fmax.sol.F))} (stand ${iMax}) ≤ ${fmt(p.Fcap as number, 4)} MN.` },
    );
  if ((p.Pcap ?? 0) > 0) {
    const capW = (p.Pcap as number) * 1000;
    warnings.push({ level: Ptot > capW ? 'warn' : 'info', message: `Power of all stands ${fmtScaled(scalePower(Ptot))} ${Ptot > capW ? 'exceeds' : '≤'} ${fmt(p.Pcap as number, 4)} kW.` });
  }
  return {
    ok: true,
    steps,
    warnings,
    outputs: [
      ...passes.map((q, i): OutputValue => ({ key: `dh${i + 1}`, label: `Draft, stand ${i + 1}`, symbol: `\\Delta h_${i + 1}`, value: q.sol.dh, unit: 'mm', primary: true })),
      ...passes.map((q, i): OutputValue => ({ key: `r${i + 1}`, label: `Reduction, stand ${i + 1}`, symbol: `r_${i + 1}`, value: (q.sol.dh / q.hIn) * 100, unit: '%' })),
      ...passes.map((q, i): OutputValue => ({ key: `F${i + 1}`, label: `Roll force, stand ${i + 1}`, symbol: `F_${i + 1}`, value: scaleForce(q.sol.F).value, unit: scaleForce(q.sol.F).unit })),
      { key: 'V0', label: 'Entry speed', symbol: 'V_0', value: passes[0].sol.v0, unit: 'm/s' },
      { key: 'Vf', label: 'Exit speed', symbol: 'V_f', value: passes[passes.length - 1].v, unit: 'm/s' },
      { key: 'P', label: 'Total power (all stands)', symbol: 'P_{\\text{total}}', value: scalePower(Ptot).value, unit: scalePower(Ptot).unit, primary: true },
    ],
  };
}

function compute(v: Values, m: Material): ComputeResult {
  const p = readRolling(v, m);
  if (!(p.h0 > p.hf && p.hf > 0)) {
    return { ok: false, outputs: [], steps: [], warnings: [{ level: 'error', message: 'Final thickness h_f must be positive and smaller than the initial thickness h₀.' }] };
  }
  if (p.rollType === 'tandem') return computeTandem(p);
  const sol = solveRolling(p);
  const model = p.model ?? 'high_fric';
  const hot = p.temp === 'hot';
  const Fscaled = scaleForce(sol.F);
  const Tscaled = scaleTorque(sol.TperRoll);
  const Pscaled = scalePower(sol.Ptotal);
  const P1scaled = scalePower(sol.PperRoll);
  const warnings: Warning[] = [];
  const steps: Step[] = [];

  steps.push({
    title: '1. Draft, maximum draft (bite) & contact length',
    tex:
      `\\Delta h = h_0 - h_f = ${texNum(p.h0)} - ${texNum(p.hf)} = ${texQ(sol.dh, 'mm')}, \\qquad ` +
      `\\Delta h_{\\max} = \\mu^2 R = ${texNum(p.mu)}^2\\times ${texNum(p.R)} = ${texQ(sol.dhMax, 'mm')}\\\\` +
      `\\alpha \\approx \\sqrt{\\frac{\\Delta h}{R}} = ${texQ(sol.alphaDeg, '^\\circ')}, \\qquad \\alpha_{\\max} = \\tan^{-1}\\mu = ${texQ(sol.alphaMaxDeg, '^\\circ')}\\\\` +
      `L = \\sqrt{R\\,\\Delta h} = \\sqrt{${texNum(p.R)}\\times ${texNum(sol.dh)}} = ${texQ(sol.L, 'mm')}, \\qquad h_{\\text{av}} = \\frac{h_0 + h_f}{2} = ${texQ(sol.hav, 'mm')}`,
  });

  steps.push({
    title: hot ? '2. Flow stress at the rolling temperature (no strain hardening)' : '2. True strain, flow stresses & plane-strain average flow stress',
    tex: hot
      ? `\\bar{Y} = Y_1 = Y_2 = ${texQ(sol.Ybar, 'MPa')}, \\qquad \\bar{Y}' = \\frac{2}{\\sqrt{3}}\\bar{Y} = ${texQ(sol.YbarPrime, 'MPa')}`
      : `\\varepsilon = \\ln\\frac{h_0}{h_f} = ${texNum(sol.eps)}, \\qquad Y_2 = K\\varepsilon^n = ${texQ(sol.YfExit, 'MPa')}, \\qquad Y_1 = ${texQ(sol.Y1, 'MPa')}\\\\` +
        `\\bar{Y} = \\frac{K\\varepsilon^n}{n+1} = \\frac{${texNum(p.K)}\\times ${texNum(sol.eps)}^{${texNum(p.n)}}}{${texNum(p.n)}+1} = ${texQ(sol.Ybar, 'MPa')}, \\qquad ` +
        `\\bar{Y}' = \\frac{2}{\\sqrt{3}}\\bar{Y} = ${texQ(sol.YbarPrime, 'MPa')}`,
  });

  const pavTex: Record<RollingModel, string> = {
    rough_avg: `p_{\\text{av}} = \\frac{Y_1 + Y_2}{2} = \\frac{${texNum(sol.Y1)} + ${texNum(sol.YfExit)}}{2} = ${texQ(sol.pav, 'MPa')}`,
    low_fric: `p_{\\text{av}} = \\bar{Y}' = ${texQ(sol.pav, 'MPa')}`,
    high_fric: `p_{\\text{av}} = \\bar{Y}'\\left(1 + \\frac{\\mu L}{2 h_{\\text{av}}}\\right) = ${texNum(sol.YbarPrime)}\\left(1 + \\frac{${texNum(p.mu)}\\times ${texNum(sol.L)}}{2\\times ${texNum(sol.hav)}}\\right) = ${texQ(sol.pav, 'MPa')}`,
    groover: `p_{\\text{av}} = \\bar{Y} = ${texQ(sol.pav, 'MPa')}`,
  };
  steps.push({
    title: `3. Mean roll pressure — ${MODEL_LABEL[model]}`,
    tex: pavTex[model],
    note: hot && model === 'rough_avg' ? 'Hot rolling: Y₁ = Y₂ = Y, so Case 1 equals Ȳ (no plane-strain factor).' : undefined,
  });

  steps.push({
    title: '4. Roll force, torque & power',
    tex:
      `F = L w p_{\\text{av}} = ${texNum(sol.L)}\\times ${texNum(p.w)}\\times ${texNum(sol.pav)} = ${texScaled(Fscaled)}\\\\` +
      `T = \\frac{F L}{2} = ${texScaled(Tscaled)}\\;\\text{per roll}, \\qquad \\omega = \\frac{2\\pi N}{60} = ${texQ(sol.omega, 'rad/s')}\\\\` +
      `P_{\\text{roll}} = T\\omega = ${texScaled(P1scaled)}, \\qquad P_{\\text{total}} = 2T\\omega = \\frac{2\\pi F L N}{60\\,000} = ${texScaled(Pscaled)}`,
    note: 'L in metres in the power formula; T and P are per roll, the total (two-high mill) is twice as large.',
  });

  steps.push({
    title: '5. Roll speed, exit/entry speeds & forward slip',
    tex:
      `V_r = \\omega R = ${texQ(sol.vr, 'm/s')}, \\qquad ` +
      (sol.vfMeasured
        ? `V_f = ${texQ(sol.vf, 'm/s')}\\;\\text{(measured)}`
        : `h_n = h_f + R\\phi_n^2 = ${texQ(sol.hn, 'mm')}, \\qquad V_f = V_r\\frac{h_n}{h_f} = ${texQ(sol.vf, 'm/s')}`) +
      `\\\\V_0 = V_f\\frac{h_f}{h_0} = ${texQ(sol.v0, 'm/s')}, \\qquad \\text{forward slip} = \\frac{V_f - V_r}{V_r} = ${texQ(sol.forwardSlip * 100, '\\%')}, \\qquad \\frac{V_f}{V_0} = \\frac{h_0}{h_f} = ${texNum(p.h0 / p.hf)}`,
    note: sol.vfMeasured
      ? 'No spreading: v₀h₀ = v_f h_f. Check V₀ < V_r < V_f.'
      : `Neutral point from H_n = ½[H₀ − (1/μ)ln(h₀/h_f)] (Kalpakjian slab solution): x_n = ${fmt(sol.xn, 3)} mm from the entry.`,
  });

  steps.push({
    title: 'Comparison of the roll-pressure cases',
    tex: MODELS.map((mdl) => {
      const pav = meanPressure(mdl, sol, p.mu);
      return `${MODEL_TEX[mdl]}: \\; p_{\\text{av}} = ${texQ(pav, 'MPa')}, \\; F = ${texScaled(scaleForce(sol.L * p.w * pav))}`;
    }).join('\\\\'),
  });

  // Bite (flat strip, shape and ring passes; thread rolling and piercing have their own geometry)
  const rtype = p.rollType ?? 'flat_2high';
  const stripLike = rtype !== 'thread' && rtype !== 'piercing';
  if (rtype === 'piercing' && p.hf >= p.h0 / 2) {
    warnings.push({ level: 'warn', message: `Piercing: h_f is the tube wall, so it must be smaller than half the billet diameter (h₀/2 = ${fmt(p.h0 / 2, 4)} mm). The drawing limits the wall.` });
  }
  if (!stripLike) {
    // no strip bite / neutral point checks for thread rolling and piercing
  } else if (sol.dh > sol.dhMax * (1 + 1e-9)) {
    warnings.push({
      level: 'warn',
      message:
        `Draft Δh = ${fmt(sol.dh, 4)} mm exceeds Δh_max = μ²R = ${fmt(sol.dhMax, 4)} mm: the rolls will not bite the strip. ` +
        `Needs μ ≥ ${fmt(sol.muMin, 3)} or R ≥ ${fmt(sol.Rmin, 4)} mm, or at least ${sol.passesMin} passes.`,
    });
  } else {
    warnings.push({ level: 'info', message: `Bite OK: Δh = ${fmt(sol.dh, 4)} mm ≤ μ²R = ${fmt(sol.dhMax, 4)} mm (α = ${fmt(sol.alphaDeg, 3)}° ≤ α_max = ${fmt(sol.alphaMaxDeg, 3)}°).` });
  }
  if (stripLike && !sol.neutralOk && !sol.vfMeasured) {
    warnings.push({ level: 'warn', message: 'The slab solution puts the neutral point outside the roll gap: friction is too low for this draft (the strip would slip).' });
  }
  if (sol.vfMeasured && !(sol.v0 < sol.vr && sol.vr < sol.vf)) {
    warnings.push({ level: 'warn', message: `Check the speeds: expected V₀ < V_r < V_f, got V₀ = ${fmt(sol.v0, 4)}, V_r = ${fmt(sol.vr, 4)}, V_f = ${fmt(sol.vf, 4)} m/s.` });
  }

  const outputs: OutputValue[] = [
    { key: 'dh', label: 'Draft', symbol: '\\Delta h', value: sol.dh, unit: 'mm' },
    { key: 'dhMax', label: 'Max draft μ²R', symbol: '\\Delta h_{\\max}', value: sol.dhMax, unit: 'mm' },
    { key: 'L', label: 'Contact length', symbol: 'L', value: sol.L, unit: 'mm' },
    ...(hot ? [] : [{ key: 'eps', label: 'True strain', symbol: '\\varepsilon', value: sol.eps }]),
    { key: 'Ybp', label: 'Plane-strain flow stress', symbol: "\\bar{Y}'", value: sol.YbarPrime, unit: 'MPa' },
    { key: 'pav', label: 'Mean roll pressure', symbol: 'p_{\\text{av}}', value: sol.pav, unit: 'MPa', primary: true },
    { key: 'F', label: 'Roll force', symbol: 'F', value: Fscaled.value, unit: Fscaled.unit, primary: true },
    { key: 'T', label: 'Torque per roll', symbol: 'T', value: Tscaled.value, unit: Tscaled.unit },
    { key: 'P1', label: 'Power per roll', symbol: 'P_{\\text{roll}}', value: P1scaled.value, unit: P1scaled.unit },
    { key: 'P', label: 'Total power (both rolls)', symbol: 'P_{\\text{total}}', value: Pscaled.value, unit: Pscaled.unit, primary: true },
    { key: 'Vr', label: 'Roll surface speed', symbol: 'V_r', value: sol.vr, unit: 'm/s' },
    { key: 'Vf', label: sol.vfMeasured ? 'Exit speed (measured)' : 'Exit speed (estimated)', symbol: 'V_f', value: sol.vf, unit: 'm/s' },
    { key: 'V0', label: 'Entry speed', symbol: 'V_0', value: sol.v0, unit: 'm/s' },
    { key: 'slip', label: 'Forward slip', symbol: '\\text{FS}', value: sol.forwardSlip * 100, unit: '%' },
  ];
  if (sol.dh > sol.dhMax * (1 + 1e-9)) {
    outputs.push(
      { key: 'muMin', label: 'Friction needed for one pass', symbol: '\\mu_{\\min}', value: sol.muMin },
      { key: 'Rmin', label: 'Roll radius needed (same μ)', symbol: 'R_{\\min}', value: sol.Rmin, unit: 'mm' },
      { key: 'passes', label: 'Min. number of passes', symbol: 'n_{\\text{passes}}', value: sol.passesMin, digits: 3 },
    );
  }

  if ((p.Fcap ?? 0) > 0) {
    const cap = (p.Fcap as number) * 1e6;
    warnings.push(
      sol.F > cap
        ? { level: 'warn', message: `Roll force ${fmtScaled(Fscaled)} exceeds the mill limit ${fmt(p.Fcap as number, 4)} MN: take a smaller draft, use smaller work rolls or roll hot.` }
        : { level: 'info', message: `Roll force OK: ${fmtScaled(Fscaled)} ≤ ${fmt(p.Fcap as number, 4)} MN (${fmt((sol.F / cap) * 100, 3)} %).` },
    );
  }
  if ((p.Pcap ?? 0) > 0) {
    const capW = (p.Pcap as number) * 1000;
    const Nmax = (p.N * capW) / sol.Ptotal;
    outputs.push({ key: 'Nmax', label: 'Max roll speed for the motor', symbol: 'N_{\\max}', value: Nmax, unit: 'rpm' });
    steps.push({
      title: 'Motor power limit',
      tex: `P \\propto N \\implies N_{\\max} = N\\frac{P_{\\text{cap}}}{P_{\\text{total}}} = ${texNum(p.N)}\\times\\frac{${texNum(p.Pcap as number)}}{${texNum(sol.Ptotal / 1000)}} = ${texQ(Nmax, 'rpm')}`,
      note: 'The force does not depend on the speed in cold rolling, so slowing the rolls is the simplest fix.',
    });
    warnings.push(
      sol.Ptotal > capW
        ? { level: 'warn', message: `Total power ${fmtScaled(Pscaled)} exceeds the motor ${fmt(p.Pcap as number, 4)} kW: run at N ≤ ${fmt(Nmax, 3)} rpm or split the reduction into more passes.` }
        : { level: 'info', message: `Motor OK: ${fmtScaled(Pscaled)} ≤ ${fmt(p.Pcap as number, 4)} kW.` },
    );
  }

  const rt = p.rollType ?? 'flat_2high';
  if (rt === 'flat_4high' || rt === 'cluster') {
    warnings.push({ level: 'info', message: 'R is the WORK-roll radius: small work rolls shorten L and cut force and power; the backup rolls only limit roll bending.' });
  } else if (rt === 'ring') {
    warnings.push({ level: 'info', message: 'Ring rolling: the wall pass is estimated with the flat-rolling formulas (h = wall thickness, w = ring height, R = main roll).' });
  } else if (rt === 'shape' || rt === 'thread' || rt === 'piercing') {
    warnings.push({ level: 'warn', message: 'This variant is shown for its kinematics; the force, torque and power are only a rough flat-rolling equivalent.' });
  }

  return { ok: true, outputs, steps, warnings };
}

function charts(v: Values, m: Material): ChartSpec[] {
  const p = readRolling(v, m);
  if (!(p.h0 > p.hf && p.hf > 0)) return [];
  if (p.rollType === 'tandem') {
    const passes = solveTandem(p);
    if (passes.some((q) => !(q.hOut < q.hIn))) return [];
    return [
      {
        id: 'rolling-tandem-force',
        title: 'Roll Force of Each Stand',
        xLabel: 'Stand',
        yLabel: 'Roll force F (MN)',
        series: [{ label: 'F = L·w·p_av', points: passes.map((q, i) => [i + 1, q.sol.F / 1e6]) }],
        markers: passes.map((q, i) => [i + 1, q.sol.F / 1e6]),
      },
      {
        id: 'rolling-tandem-speed',
        title: 'Strip Speed vs. Thickness (h·v = constant)',
        xLabel: 'Strip thickness h (mm)',
        yLabel: 'Strip speed v (m/s)',
        series: [{ label: 'v = h₀v₀/h', points: linspace(p.hf, p.h0, 60).map((q) => [q, (passes[0].sol.v0 * p.h0) / q]) }],
        markers: passes.map((q) => [q.hOut, q.v]),
      },
    ];
  }
  const sol = solveRolling(p);
  const model = p.model ?? 'high_fric';

  const phis = linspace(sol.alphaRad, 0, 90);
  const hill: [number, number][] = phis.map((phi) => [p.R * (sol.alphaRad - phi), hillPressure(p, sol, phi)]);

  const dMax = Math.max(sol.dh * 1.8, sol.dhMax * 1.2, p.h0 * 0.05);
  const ds = linspace(Math.min(0.01, dMax / 200), Math.min(dMax, p.h0 * 0.8), 70);
  const fPts: [number, number][] = ds.map((d) => [d, solveRolling(p, p.h0 - d).F / 1e6]);
  const fLow: [number, number][] = ds.map((d) => [d, solveRolling({ ...p, model: 'low_fric' }, p.h0 - d).F / 1e6]);
  const yTop = Math.max(...fPts.map((q) => q[1]));

  return [
    {
      id: 'rolling-friction-hill',
      title: 'Friction Hill: Roll Pressure Along the Contact Arc',
      xLabel: 'Arc distance from the entry (mm)',
      yLabel: 'Roll pressure p (MPa)',
      series: [
        { label: "Slab solution (constant Ȳ′), peak at the neutral point", points: hill },
        { label: `Mean pressure p_av (${MODEL_TEX[model].replace(/\\text\{|\}/g, '')})`, points: [[0, sol.pav], [sol.L, sol.pav]], dashed: true },
      ],
      marker: sol.neutralOk ? [sol.xn, hillPressure(p, sol, sol.phiN)] : undefined,
    },
    {
      id: 'rolling-force-draft',
      title: 'Roll Force vs. Draft Δh',
      xLabel: 'Draft Δh = h₀ − h_f (mm)',
      yLabel: 'Roll force F (MN)',
      series: [
        { label: MODEL_LABEL[model].split(':')[0], points: fPts },
        ...(model !== 'low_fric' ? [{ label: 'Case 2 · low friction', points: fLow, dashed: true }] : []),
        { label: 'Max draft μ²R (bite limit)', points: [[sol.dhMax, 0], [sol.dhMax, yTop]] as [number, number][], dashed: true },
      ],
      marker: [sol.dh, sol.F / 1e6],
    },
  ];
}

function RollingView({ values, material, progress, result }: ViewProps) {
  const [strain, setStrain] = useState(false);
  if (!result.ok) return <div className="view-empty">{tr('Set h_f < h₀ to run the rolling simulation.')}</div>;
  const p = readRolling(values, material);
  const sol = solveView(p);
  const hot = p.temp === 'hot';
  const d = rollingDrawing(p, sol, progress, { hill: (phi) => hillPressure(p, sol, phi), strain, work: hot && material.Tm > 750 ? 'hot' : 'work' });
  return (
    <div className="proc-view">
      <Sheet W={ROLL_W} H={d.H} view={d.view} scale={d.scale} pal={getMetalPalette(material, false)} shapes={d.shapes} label={`Rolling (${p.rollType}) of ${material.name}: h0=${p.h0} mm reduced to hf=${p.hf} mm`} />
      <Hud items={[['Material', material.name], ...d.hud]} />
      <ContourBar show={strain} onToggle={() => setStrain((v) => !v)} current={`Plane-strain pass, ε = ln(h₀/h_f) = ${fmt(sol.eps, 3)}`} max={d.eMax} />
    </div>
  );
}

export const rollingModule: ProcessModule = {
  id: 'rolling',
  name: 'Rolling (2-High, 4-High, Cluster, Shape, Ring, Thread & Tube Piercing)',
  category: 'bulk',
  chapter: 'Bulk Deformation',
  summary:
    'Draft Δh and the bite limit Δh_max = μ²R (with the friction, roll radius or number of passes needed), contact length L = √(RΔh), ' +
    "plane-strain flow stress Ȳ′ = 1.15Ȳ, mean roll pressure by Case 1 (Y₁+Y₂)/2, Case 2 Ȳ′ or Case 3 Ȳ′(1 + μL/2h_av), roll force F = L·w·p_av, " +
    'torque T = FL/2 and power per roll / total, roll and strip speeds, forward slip (measured or from the neutral point), friction hill, ' +
    'hot rolling with a constant flow stress, and mill force / motor power limits.',
  inputs,
  materialProps,
  defaultMaterial: 'al6061o',
  compute,
  duration: () => 10,
  charts,
  frame: (v, m, progress) => {
    const p = readRolling(v, m);
    return rollingProbe(p.rollType ?? 'flat_2high', p, solveView(p), progress);
  },
  solid: (v, m, progress, opts) => {
    const p = readRolling(v, m);
    return rollingSolid(p, solveView(p), progress, opts, p.temp === 'hot' && m.Tm > 750);
  },
  // no formula for shapes, threads and tubes: their numbers are those of a flat strip
  practice: (op) => (['shape', 'thread', 'piercing'].includes(op) ? false : op === 'tandem' ? { facts: [{ label: 'Reduction in every stand', value: 'the same' }] } : {}),
  View: RollingView,
};
