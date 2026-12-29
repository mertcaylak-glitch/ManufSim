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
import { fmt, scaleForce, scalePower, texNum, texQ, texScaled } from '../../core/format';
import { getMetalPalette, strainScale } from '../../core/colormap';
import { DEG, linspace } from '../../core/numeric';
import { ContourBar } from '../../components/svg/ContourBar';
import { Hud, Sheet, StageStrip } from '../../components/svg/SceneView';
import { num, str } from '../../core/values';
import type { Material } from '../../materials/materials';
import { W, drawingDrawing } from './draw';
import { drawingSolid } from './solid';
import { passProbe } from './scene';
import { tr } from '../../i18n';

/**
 * Wire, rod & tube drawing (Kalpakjian Ch. 6).
 *   ε = ln(A0/Af), Ȳ = K εⁿ/(n+1)
 *   ideal               σd = Ȳ ln(A0/Af)
 *   ideal + friction    σd = Ȳ (1 + tanα/μ)[1 − (Af/A0)^(μ cotα)]
 *   friction+redundant  σd = Φ Ȳ (1 + μ/α) ln(A0/Af),  Φ = 1 + 0.12 h/L or 0.88 + 0.12 h/L (Kalpakjian)
 *   work factor         σd = (1 + w) Ȳ ln(A0/Af)
 *   work split          σd = Ȳ ln(A0/Af)·(1 + w_r)/(1 − w_f), redundant work w_r of the ideal, friction w_f of the total work
 *   F = σd Af, P = F v, die pressure at exit p = Yf − σd, drawable if σd < Yf = K εⁿ
 * Tube variants use annular areas A = π t (D − t). Tandem drawing splits the strain equally over N dies.
 */

export type DrawModel = 'ideal' | 'slab' | 'redundant_unit' | 'redundant_kalp' | 'work_factor' | 'efficiency';
export type DrawProcessType = 'wire_single' | 'wire_tandem' | 'tube_sinking' | 'tube_fixed_plug' | 'tube_floating_plug' | 'tube_moving_mandrel';

const MODELS: DrawModel[] = ['ideal', 'slab', 'redundant_unit', 'redundant_kalp', 'work_factor', 'efficiency'];
const TYPES: DrawProcessType[] = ['wire_single', 'wire_tandem', 'tube_sinking', 'tube_fixed_plug', 'tube_floating_plug', 'tube_moving_mandrel'];

export interface DrawParams {
  drawType?: DrawProcessType;
  model?: DrawModel;
  D0: number;
  Df: number;
  alpha: number;
  mu: number;
  /** extra (friction + redundant) work as % of the ideal work */
  workExtra?: number;
  /** work split: redundant work as % of the ideal work, friction work as % of the total work */
  redundant?: number;
  friction?: number;
  /** final drawing (exit) speed, m/s */
  vExit: number;
  K: number;
  n: number;
  /** tube wall thickness at entry / exit, mm */
  t0?: number;
  tf?: number;
  /** tandem: number of dies, intermediate anneal, max area reduction per pass (%) */
  passes?: number;
  anneal?: boolean;
  rPassMax?: number;
}

const isTube = (t?: DrawProcessType) =>
  t === 'tube_sinking' || t === 'tube_fixed_plug' || t === 'tube_floating_plug' || t === 'tube_moving_mandrel';

function readDraw(v: Values, m: Material): DrawParams {
  const drawType = (TYPES as string[]).includes(str(v, 'drawType')) ? (str(v, 'drawType') as DrawProcessType) : 'wire_single';
  return {
    drawType,
    model: (MODELS as string[]).includes(str(v, 'model')) ? (str(v, 'model') as DrawModel) : 'slab',
    D0: num(v, 'D0'),
    Df: num(v, 'Df'),
    alpha: num(v, 'alpha'),
    mu: num(v, 'mu'),
    workExtra: num(v, 'workExtra') || 0,
    redundant: num(v, 'redundant') || 0,
    friction: num(v, 'friction') || 0,
    vExit: num(v, 'vExit'),
    K: m.K,
    n: m.n,
    t0: num(v, 't0'),
    tf: num(v, 'tf'),
    passes: drawType === 'wire_tandem' ? Math.max(1, Math.round(num(v, 'passes') || 2)) : 1,
    anneal: str(v, 'anneal') === 'yes',
    rPassMax: num(v, 'rPassMax') || 30,
  };
}

/** Cross-sectional area: solid round, or tube annulus π t (D − t). */
export function drawArea(p: DrawParams, D: number, t?: number): number {
  return isTube(p.drawType) && t !== undefined ? Math.PI * t * (D - t) : (Math.PI * D * D) / 4;
}

export interface DrawSolution {
  A0: number;
  Af: number;
  r: number;
  eps: number;
  /** prior (cold-work) strain at entry, for tandem passes without anneal */
  epsPre: number;
  Ybar: number;
  YfExit: number;
  h: number;
  L: number;
  Phi: number;
  phiClamped: boolean;
  sigmaIdeal: number;
  sigmaFricOnly: number;
  sigmaRedundantOnly: number;
  sigmaD: number;
  pDieExit: number;
  F: number;
  P: number;
  vEntry: number;
}

/**
 * Solves one die. `Df`/`alphaDeg` overrides are used by the charts; `epsPre` is the strain the
 * material already carries (tandem drawing without intermediate anneal), `A0In`/`AfIn` override the areas.
 */
export function solveDrawing(
  p: DrawParams,
  Df = p.Df,
  alphaDeg = p.alpha,
  epsPre = 0,
  areas?: { A0: number; Af: number; D0: number; Df: number },
): DrawSolution {
  const D0 = areas?.D0 ?? p.D0;
  const Dexit = areas?.Df ?? Df;
  const tube = isTube(p.drawType);
  const A0 = areas?.A0 ?? drawArea(p, D0, p.t0);
  const Af = areas?.Af ?? drawArea(p, Dexit, tube ? p.tf : undefined);
  const r = (A0 - Af) / A0;
  const eps = Math.log(A0 / Af);
  const e1 = epsPre;
  const e2 = epsPre + eps;
  const Ybar =
    eps > 0
      ? e1 > 1e-12
        ? (p.K * (Math.pow(e2, p.n + 1) - Math.pow(e1, p.n + 1))) / ((p.n + 1) * (e2 - e1))
        : (p.K * Math.pow(eps, p.n)) / (p.n + 1)
      : 0;
  const YfExit = e2 > 0 ? p.K * Math.pow(e2, p.n) : 0;
  const alphaRad = alphaDeg * DEG;
  const model = p.model ?? 'slab';
  // Deformation-zone shape: rods use the mean diameter, tubes the mean wall thickness.
  const h = tube ? 0.5 * ((p.t0 ?? 0) + (p.tf ?? 0)) : 0.5 * (D0 + Dexit);
  const radialTravel = tube ? Math.max((D0 - Dexit) / 2, (p.t0 ?? 0) - (p.tf ?? 0)) : (D0 - Dexit) / 2;
  const L = radialTravel / Math.sin(alphaRad);
  const PhiRaw = model === 'redundant_kalp' ? 0.88 + 0.12 * (h / L) : 1 + 0.12 * (h / L);
  const Phi = Math.max(1, PhiRaw);
  const sigmaIdeal = Ybar * eps;
  const sigmaFricOnly = sigmaIdeal * (p.mu / alphaRad);
  const sigmaRedundantOnly = sigmaIdeal * (Phi - 1);

  let sigmaD: number;
  if (model === 'ideal') {
    sigmaD = sigmaIdeal;
  } else if (model === 'slab') {
    const B = p.mu / Math.tan(alphaRad);
    sigmaD = B > 1e-9 ? Ybar * (1 + 1 / B) * (1 - Math.pow(Af / A0, B)) : sigmaIdeal;
  } else if (model === 'work_factor') {
    sigmaD = sigmaIdeal * (1 + (p.workExtra ?? 0) / 100);
  } else if (model === 'efficiency') {
    sigmaD = (sigmaIdeal * (1 + (p.redundant ?? 0) / 100)) / (1 - (p.friction ?? 0) / 100);
  } else {
    sigmaD = Phi * Ybar * (1 + p.mu / alphaRad) * eps;
  }

  const pDieExit = Math.max(0, YfExit - sigmaD);
  const F = sigmaD * Af;
  const P = F * p.vExit;
  const vEntry = p.vExit * (Af / A0);
  return {
    A0,
    Af,
    r,
    eps,
    epsPre,
    Ybar,
    YfExit,
    h,
    L,
    Phi,
    phiClamped: (model === 'redundant_kalp' || model === 'redundant_unit') && PhiRaw < 1,
    sigmaIdeal,
    sigmaFricOnly,
    sigmaRedundantOnly,
    sigmaD,
    pDieExit,
    F,
    P,
    vEntry,
  };
}

export interface PassResult extends DrawSolution {
  index: number;
  Din: number;
  Dout: number;
  vOut: number;
}

/** Tandem drawing: N dies with equal strain per die; the material keeps its cold work unless annealed between dies. */
export function solveTandem(p: DrawParams): { passes: PassResult[]; Ptotal: number } {
  const N = Math.max(1, p.passes ?? 1);
  const epsTot = 2 * Math.log(p.D0 / p.Df);
  const passes: PassResult[] = [];
  let Ptotal = 0;
  for (let i = 0; i < N; i++) {
    const Din = p.D0 * Math.exp((-epsTot * i) / N / 2);
    const Dout = p.D0 * Math.exp((-epsTot * (i + 1)) / N / 2);
    const vOut = p.vExit * (p.Df / Dout) ** 2; // volume constancy with the final speed fixed
    const s = solveDrawing({ ...p, vExit: vOut }, Dout, p.alpha, p.anneal ? 0 : (epsTot * i) / N, {
      A0: (Math.PI * Din * Din) / 4,
      Af: (Math.PI * Dout * Dout) / 4,
      D0: Din,
      Df: Dout,
    });
    Ptotal += s.P;
    passes.push({ ...s, index: i + 1, Din, Dout, vOut });
  }
  return { passes, Ptotal };
}

const MODEL_LABEL: Record<DrawModel, string> = {
  ideal: 'Ideal (frictionless)',
  slab: 'Ideal + friction (slab)',
  redundant_unit: 'Friction + redundant work, Φ = 1 + 0.12 h/L',
  redundant_kalp: 'Friction + redundant work, Φ = 0.88 + 0.12 h/L',
  work_factor: 'Friction + redundant work as % of ideal',
  efficiency: 'Work split: redundant % of ideal, friction % of total',
};

const CMP_LABEL: Record<DrawModel, string> = {
  ideal: 'Ideal',
  slab: 'Ideal + friction (slab)',
  redundant_unit: 'Friction + redundant (1 + 0.12 h/L)',
  redundant_kalp: 'Friction + redundant (Kalpakjian form)',
  work_factor: 'Friction + redundant as \\% of ideal',
  efficiency: 'Redundant \\% of ideal, friction \\% of total',
};

/** What the tool in the bore changes; the formulas do not contain it. */
const INNER_TOOL: Record<string, string> = {
  tube_fixed_plug: 'The plug stands still and rubs on the bore, so the real drawing stress is somewhat higher.',
  tube_floating_plug: 'The plug finds its own place in the die and rubs on the bore less than a fixed one.',
  tube_moving_mandrel: 'The mandrel runs along with the tube and helps to pull it, so the real drawing stress is somewhat lower.',
};

const usesDie = (v: Values) => ['slab', 'redundant_unit', 'redundant_kalp'].includes(str(v, 'model'));
const tubeSel = (v: Values) => isTube(str(v, 'drawType') as DrawProcessType);
const tandemSel = (v: Values) => str(v, 'drawType') === 'wire_tandem';

const inputs: InputField[] = [
  {
    key: 'drawType',
    label: 'Drawing process variant',
    group: 'Process Configuration',
    kind: 'select',
    default: 'wire_single',
    options: [
      { value: 'wire_single', label: 'Rod / wire drawing — single die' },
      { value: 'wire_tandem', label: 'Tandem (multi-die) wire drawing with capstans' },
      { value: 'tube_sinking', label: 'Tube sinking (no internal mandrel)' },
      { value: 'tube_fixed_plug', label: 'Tube drawing on a fixed plug (tie rod)' },
      { value: 'tube_floating_plug', label: 'Tube drawing on a floating plug' },
      { value: 'tube_moving_mandrel', label: 'Tube drawing on a moving mandrel' },
    ],
  },
  {
    key: 'model',
    label: 'Drawing-stress formulation',
    group: 'Process Configuration',
    kind: 'select',
    default: 'slab',
    help: 'The steps also compare all formulations.',
    options: [
      { value: 'ideal', label: 'Ideal: σ_d = Ȳ ln(A₀/A_f)' },
      { value: 'slab', label: 'Ideal + friction: σ_d = Ȳ(1 + tanα/μ)[1 − (A_f/A₀)^(μ cotα)]' },
      { value: 'redundant_unit', label: 'Friction + redundant: Φ = 1 + 0.12 h/L' },
      { value: 'redundant_kalp', label: 'Friction + redundant: Φ = 0.88 + 0.12 h/L (Kalpakjian)' },
      { value: 'work_factor', label: 'Friction + redundant work given as % of ideal work' },
      { value: 'efficiency', label: 'Work split: redundant % of ideal + friction % of total' },
    ],
  },
  {
    key: 'workExtra',
    label: 'Friction + redundant work (% of ideal)',
    symbol: 'w',
    unit: '%',
    group: 'Process Configuration',
    kind: 'number',
    min: 0,
    max: 500,
    default: 40,
    showIf: (v) => str(v, 'model') === 'work_factor',
  },
  {
    key: 'redundant',
    label: 'Redundant work (% of ideal work)',
    symbol: 'w_r',
    unit: '%',
    group: 'Process Configuration',
    kind: 'number',
    min: 0,
    max: 300,
    default: 30,
    showIf: (v) => str(v, 'model') === 'efficiency',
  },
  {
    key: 'friction',
    label: 'Friction work (% of total work)',
    symbol: 'w_f',
    unit: '%',
    group: 'Process Configuration',
    kind: 'number',
    min: 0,
    max: 90,
    default: 25,
    showIf: (v) => str(v, 'model') === 'efficiency',
  },
  {
    key: 'D0',
    label: 'Entry diameter (tube: outer)',
    symbol: 'D_0',
    unit: 'mm',
    group: 'Wire / Rod / Tube Geometry',
    kind: 'number',
    min: 0.05,
    max: 1000,
    default: 10,
  },
  {
    key: 'Df',
    label: 'Exit diameter (tube: outer)',
    symbol: 'D_f',
    unit: 'mm',
    group: 'Wire / Rod / Tube Geometry',
    kind: 'number',
    min: 0.01,
    max: 999,
    default: 8,
  },
  {
    key: 't0',
    label: 'Tube wall thickness at entry',
    symbol: 't_0',
    unit: 'mm',
    group: 'Wire / Rod / Tube Geometry',
    kind: 'number',
    min: 0.01,
    max: 200,
    default: 1.5,
    showIf: tubeSel,
  },
  {
    key: 'tf',
    label: 'Tube wall thickness at exit',
    symbol: 't_f',
    unit: 'mm',
    group: 'Wire / Rod / Tube Geometry',
    kind: 'number',
    min: 0.01,
    max: 200,
    default: 1.2,
    help: 'Tube sinking keeps the wall ≈ constant (t_f ≈ t₀); a plug thins the wall.',
    showIf: tubeSel,
  },
  {
    key: 'passes',
    label: 'Number of dies (passes)',
    symbol: 'N',
    group: 'Tandem Pass Schedule',
    kind: 'number',
    min: 1,
    max: 20,
    step: 1,
    default: 2,
    help: 'The total strain is split equally between the dies.',
    showIf: tandemSel,
  },
  {
    key: 'anneal',
    label: 'Intermediate annealing between dies',
    group: 'Tandem Pass Schedule',
    kind: 'select',
    default: 'no',
    showIf: tandemSel,
    options: [
      { value: 'no', label: 'No — the wire keeps its cold work (strain accumulates)' },
      { value: 'yes', label: 'Yes — strain is reset to zero before every die' },
    ],
  },
  {
    key: 'rPassMax',
    label: 'Allowed area reduction per pass (for planning)',
    symbol: 'r_{\\max}',
    unit: '%',
    group: 'Tandem Pass Schedule',
    kind: 'number',
    min: 1,
    max: 90,
    default: 30,
    showIf: tandemSel,
  },
  {
    key: 'alpha',
    label: 'Die half-angle',
    symbol: '\\alpha',
    unit: '°',
    group: 'Die & Friction',
    kind: 'number',
    min: 1,
    max: 45,
    default: 8,
    showIf: usesDie,
  },
  {
    key: 'mu',
    label: 'Die friction coefficient',
    symbol: '\\mu',
    group: 'Die & Friction',
    kind: 'number',
    min: 0,
    max: 0.6,
    default: 0.1,
    showIf: usesDie,
  },
  {
    key: 'vExit',
    label: 'Drawing speed (exit / final capstan)',
    symbol: 'v',
    unit: 'm/s',
    group: 'Kinematics',
    kind: 'number',
    min: 0.001,
    max: 100,
    default: 0.5,
  },
];

function stressTex(p: DrawParams, s: DrawSolution, model: DrawModel): string {
  const a = p.alpha * DEG;
  switch (model) {
    case 'ideal':
      return `\\sigma_d = \\bar{Y}\\ln\\frac{A_0}{A_f} = ${texNum(s.Ybar)}\\times ${texNum(s.eps)} = ${texQ(s.sigmaD, 'MPa')}`;
    case 'slab': {
      if (!(p.mu > 1e-9)) return `\\mu = 0 \\implies \\sigma_d = \\bar{Y}\\ln\\frac{A_0}{A_f} = ${texQ(s.sigmaD, 'MPa')}`;
      const tanA = Math.tan(a);
      const B = p.mu / tanA;
      return (
        `\\sigma_d = \\bar{Y}\\left(1 + \\frac{\\tan\\alpha}{\\mu}\\right)\\left[1 - \\left(\\frac{A_f}{A_0}\\right)^{\\mu\\cot\\alpha}\\right]\\\\` +
        `\\frac{\\tan\\alpha}{\\mu} = ${texNum(tanA / p.mu)}, \\qquad \\mu\\cot\\alpha = ${texNum(B)}, \\qquad \\left(\\frac{A_f}{A_0}\\right)^{\\mu\\cot\\alpha} = ${texNum(Math.pow(s.Af / s.A0, B))}\\\\` +
        `\\sigma_d = ${texNum(s.Ybar)}\\,(1 + ${texNum(tanA / p.mu)})(1 - ${texNum(Math.pow(s.Af / s.A0, B))}) = ${texQ(s.sigmaD, 'MPa')}`
      );
    }
    case 'work_factor':
      return `\\sigma_d = (1 + w)\\,\\bar{Y}\\ln\\frac{A_0}{A_f} = ${texNum(1 + (p.workExtra ?? 0) / 100)}\\times ${texNum(s.sigmaIdeal)} = ${texQ(s.sigmaD, 'MPa')}`;
    case 'efficiency':
      return (
        `F_{\\text{total}} = F_{\\text{ideal}} + w_r F_{\\text{ideal}} + w_f F_{\\text{total}} \\implies \\sigma_d = \\frac{(1 + w_r)\\,\\bar{Y}\\ln(A_0/A_f)}{1 - w_f}\\\\` +
        `\\sigma_d = \\frac{${texNum(1 + (p.redundant ?? 0) / 100)}\\times ${texNum(s.sigmaIdeal)}}{${texNum(1 - (p.friction ?? 0) / 100)}} = ${texQ(s.sigmaD, 'MPa')}`
      );
    default: {
      const c0 = model === 'redundant_kalp' ? '0.88' : '1';
      return (
        `h = ${isTube(p.drawType) ? '\\frac{t_0 + t_f}{2}' : '\\frac{D_0 + D_f}{2}'} = ${texQ(s.h, 'mm')}, \\qquad L = ${isTube(p.drawType) ? '\\frac{\\max[(D_0 - D_f)/2,\\; t_0 - t_f]}{\\sin\\alpha}' : '\\frac{D_0 - D_f}{2\\sin\\alpha}'} = ${texQ(s.L, 'mm')}, \\qquad \\alpha = ${texNum(a)}\\,\\text{rad}\\\\` +
        `\\Phi = ${c0} + 0.12\\frac{h}{L} = ${c0} + 0.12\\times ${texNum(s.h / s.L)} = ${s.phiClamped ? `${texNum(Number(c0) + (0.12 * s.h) / s.L)} \\implies \\Phi = 1` : texNum(s.Phi)}\\\\` +
        `\\sigma_d = \\Phi\\bar{Y}\\left(1 + \\frac{\\mu}{\\alpha}\\right)\\ln\\frac{A_0}{A_f} = ${texNum(s.Phi)}\\times ${texNum(s.Ybar)}\\,(1 + ${texNum(p.mu / a)})\\times ${texNum(s.eps)} = ${texQ(s.sigmaD, 'MPa')}`
      );
    }
  }
}

function compute(v: Values, m: Material): ComputeResult {
  const p = readDraw(v, m);
  const fail = (message: string): ComputeResult => ({ ok: false, outputs: [], steps: [], warnings: [{ level: 'error', message }] });
  if (!(p.D0 > 0 && p.Df > 0)) return fail('Diameters must be positive.');
  const tube = isTube(p.drawType);
  if (tube) {
    if (!((p.t0 ?? 0) > 0 && (p.tf ?? 0) > 0 && 2 * (p.t0 ?? 0) < p.D0 && 2 * (p.tf ?? 0) < p.Df)) {
      return fail('Tube wall thicknesses must be positive and less than half of the outer diameters.');
    }
    if (p.drawType !== 'tube_sinking' && !(p.Df <= p.D0)) return fail('Exit outer diameter D_f cannot exceed the entry diameter D₀.');
    if (p.drawType === 'tube_sinking' && !(p.Df < p.D0)) return fail('Tube sinking reduces the outer diameter: D_f must be smaller than D₀.');
  } else if (!(p.Df < p.D0)) {
    return fail('Exit diameter D_f must be smaller than the entry diameter D₀.');
  }

  const sol = solveDrawing(p);
  if (!(sol.A0 > sol.Af)) return fail('The exit cross-section must be smaller than the entry cross-section (A_f < A₀).');

  const model = p.model ?? 'slab';
  const warnings: Warning[] = [];
  if (p.drawType === 'tube_sinking' && (p.tf ?? 0) < 0.97 * (p.t0 ?? 0)) {
    warnings.push({ level: 'warn', message: 'Tube sinking has no internal tool: the wall stays about constant (or thickens slightly). Set t_f ≈ t₀ for a realistic sinking pass.' });
  }
  const steps: Step[] = [];

  steps.push({
    title: '1. Areas, area reduction & true strain',
    tex: tube
      ? `A_0 = \\pi t_0(D_0 - t_0) = \\pi(${texNum(p.t0!)})(${texNum(p.D0)} - ${texNum(p.t0!)}) = ${texQ(sol.A0, 'mm^2')}, \\qquad ` +
        `A_f = \\pi t_f(D_f - t_f) = ${texQ(sol.Af, 'mm^2')}\\\\` +
        `r = \\frac{A_0 - A_f}{A_0} = ${texQ(sol.r * 100, '\\%')}, \\qquad \\varepsilon = \\ln\\frac{A_0}{A_f} = ${texNum(sol.eps)}`
      : `A_0 = \\frac{\\pi D_0^2}{4} = ${texQ(sol.A0, 'mm^2')}, \\qquad A_f = \\frac{\\pi D_f^2}{4} = ${texQ(sol.Af, 'mm^2')}\\\\` +
        `r = \\frac{A_0 - A_f}{A_0} = ${texQ(sol.r * 100, '\\%')}, \\qquad \\varepsilon = \\ln\\frac{A_0}{A_f} = 2\\ln\\frac{D_0}{D_f} = ${texNum(sol.eps)}`,
  });

  steps.push({
    title: '2. Average flow stress & flow stress of the drawn product',
    tex:
      `\\bar{Y} = \\frac{K\\varepsilon^n}{n+1} = \\frac{${texNum(p.K)}\\times ${texNum(sol.eps)}^{${texNum(p.n)}}}{${texNum(p.n)}+1} = ${texQ(sol.Ybar, 'MPa')}, \\qquad ` +
      `Y_f = K\\varepsilon^n = ${texQ(sol.YfExit, 'MPa')}`,
  });

  steps.push({
    title: `3. Drawing stress${p.drawType === 'wire_tandem' ? ' if drawn in ONE die (comparison)' : ''} — ${MODEL_LABEL[model]}`,
    tex: stressTex(p, sol, model),
    note: model === 'redundant_unit' || model === 'redundant_kalp' ? 'μ/α uses α in radians. Two forms of Φ are in use: 1 + 0.12 h/L and 0.88 + 0.12 h/L (Kalpakjian).' : model === 'efficiency' ? 'Friction is a share of the total work, so the total stands on both sides: adding the two percentages to the ideal work is wrong.' : undefined,
  });

  const Fscaled = scaleForce(sol.F);
  const Pscaled = scalePower(sol.P);
  steps.push({
    title: '4. Drawing force, power & die pressure at the exit',
    tex:
      `F = \\sigma_d A_f = ${texNum(sol.sigmaD)}\\times ${texNum(sol.Af)} = ${texScaled(Fscaled)}, \\qquad P = F v = ${texScaled(Pscaled)}\\\\` +
      (sol.sigmaD < sol.YfExit
        ? `p_{\\text{exit}} = Y_f - \\sigma_d = ${texNum(sol.YfExit)} - ${texNum(sol.sigmaD)} = ${texQ(sol.pDieExit, 'MPa')}`
        : `\\sigma_d = ${texQ(sol.sigmaD, 'MPa')} \\ge Y_f = ${texQ(sol.YfExit, 'MPa')}`),
    note: sol.sigmaD < sol.YfExit ? undefined : 'The drawn part yields at the exit: this pass is not possible, and p_exit = Y_f − σ_d has no meaning.',
  });

  // Comparison of formulations
  const cmp = MODELS.map((mdl) => {
    const s = solveDrawing({ ...p, model: mdl });
    return `\\text{${CMP_LABEL[mdl]}}: \\; \\sigma_d = ${texQ(s.sigmaD, 'MPa')}, \\; F = ${texScaled(scaleForce(s.F))}`;
  });
  steps.push({
    title: 'Comparison of the drawing-stress formulations',
    tex: cmp.join('\\\\'),
    note: `Friction-based rows use μ = ${p.mu}, α = ${p.alpha}°; the %-of-ideal row uses ${p.workExtra}%, the work split ${p.redundant}% / ${p.friction}%.`,
  });

  const nRmax = 1 - Math.exp(-(p.n + 1));
  steps.push({
    title: 'Drawability limit (ideal drawing)',
    tex:
      `\\sigma_d = Y_f:\\; \\bar{Y}\\varepsilon = K\\varepsilon^n \\implies \\varepsilon_{\\max} = n + 1 = ${texNum(p.n + 1)} \\implies r_{\\max} = 1 - e^{-(n+1)} = ${texQ(nRmax * 100, '\\%')}`,
    note: 'Perfectly plastic material (n = 0): r_max = 1 − 1/e = 63.2 %. Friction and redundant work lower the practical limit.',
  });

  const ratio = sol.sigmaD / sol.YfExit;
  const outputs: OutputValue[] = [
    { key: 'r', label: 'Area reduction', symbol: 'r', value: sol.r * 100, unit: '%', primary: true },
    { key: 'eps', label: 'True strain', symbol: '\\varepsilon', value: sol.eps },
    { key: 'Ybar', label: 'Average flow stress', symbol: '\\bar{Y}', value: sol.Ybar, unit: 'MPa' },
    { key: 'sigIdeal', label: 'Ideal drawing stress', symbol: '\\sigma_{\\text{ideal}}', value: sol.sigmaIdeal, unit: 'MPa' },
    { key: 'sigmaD', label: 'Drawing stress', symbol: '\\sigma_d', value: sol.sigmaD, unit: 'MPa', primary: true },
    { key: 'F', label: 'Drawing force', symbol: 'F', value: Fscaled.value, unit: Fscaled.unit, primary: true },
    { key: 'P', label: 'Drawing power', symbol: 'P', value: Pscaled.value, unit: Pscaled.unit, primary: true },
    { key: 'Yf', label: 'Flow stress of drawn product', symbol: 'Y_f', value: sol.YfExit, unit: 'MPa' },
    { key: 'ratio', label: 'Drawing stress / flow stress', symbol: '\\sigma_d/Y_f', value: ratio * 100, unit: '%' },
    ...(ratio < 1 ? [{ key: 'pExit', label: 'Die pressure at exit', symbol: 'p_{\\text{exit}}', value: sol.pDieExit, unit: 'MPa' }] : []),
    { key: 'rmax', label: 'Max reduction per pass (ideal)', symbol: 'r_{\\max}', value: nRmax * 100, unit: '%' },
  ];

  if (p.drawType === 'wire_tandem') {
    const tan = solveTandem(p);
    const nMin = Math.ceil(Math.log(sol.A0 / sol.Af) / Math.log(1 / (1 - (p.rPassMax ?? 30) / 100)) - 1e-9);
    const rows = tan.passes.map(
      (q) =>
        `\\text{Die ${q.index}: } ${texNum(q.Din)} \\to ${texQ(q.Dout, 'mm')}, \\; \\varepsilon_{\\text{pre}} = ${texNum(q.epsPre)}, \\; \\bar{Y} = ${texNum(q.Ybar)}, \\; \\sigma_d = ${texQ(q.sigmaD, 'MPa')}, \\; Y_f = ${texNum(q.YfExit)}, \\; P = ${texScaled(scalePower(q.P))}`,
    );
    steps.push({
      title: `Tandem schedule — ${tan.passes.length} dies, equal strain ε = ${fmt(sol.eps / tan.passes.length, 3)} per die`,
      tex: rows.join('\\\\'),
      note: p.anneal
        ? 'Annealed between dies: every die starts from zero strain, Ȳ = Kεⁿ/(n+1) with the strain of that die.'
        : 'No anneal: die i starts with the accumulated strain ε_pre, so Ȳ = K(ε₂ⁿ⁺¹ − ε₁ⁿ⁺¹)/[(n+1)(ε₂ − ε₁)].',
    });
    steps.push({
      title: 'Number of passes for the allowed reduction per pass',
      tex: `(1 - r_{\\max})^N \\le \\frac{A_f}{A_0} \\implies N \\ge \\frac{\\ln(A_0/A_f)}{\\ln[1/(1 - r_{\\max})]} = \\frac{${texNum(Math.log(sol.A0 / sol.Af))}}{${texNum(Math.log(1 / (1 - (p.rPassMax ?? 30) / 100)))}} \\implies N_{\\min} = ${nMin}`,
    });
    const worst = tan.passes.reduce((a, b) => (b.sigmaD / b.YfExit > a.sigmaD / a.YfExit ? b : a));
    const last = tan.passes[tan.passes.length - 1];
    // In tandem mode the single-die values are only a comparison: show the last die instead.
    for (const k of ['sigmaD', 'F', 'P', 'ratio', 'pExit']) {
      const i = outputs.findIndex((o) => o.key === k);
      if (i >= 0) outputs.splice(i, 1);
    }
    const Flast = scaleForce(last.F);
    outputs.push(
      { key: 'sigmaD', label: `Drawing stress, last die`, symbol: '\\sigma_{d,N}', value: last.sigmaD, unit: 'MPa', primary: true },
      { key: 'F', label: 'Pulling force, last die', symbol: 'F_N', value: Flast.value, unit: Flast.unit, primary: true },
    );
    outputs.push(
      { key: 'Ptot', label: `Total power (${tan.passes.length} dies)`, symbol: 'P_{\\text{total}}', value: scalePower(tan.Ptotal).value, unit: scalePower(tan.Ptotal).unit, primary: true },
      { key: 'worst', label: `Highest σ_d / Y_f (die ${worst.index})`, symbol: '\\max\\sigma_d/Y_f', value: (worst.sigmaD / worst.YfExit) * 100, unit: '%' },
      { key: 'nmin', label: `Passes needed at r ≤ ${p.rPassMax} %`, symbol: 'N_{\\min}', value: nMin, digits: 3 },
    );
    for (const q of tan.passes) {
      if (q.sigmaD >= q.YfExit) {
        warnings.push({ level: 'error', message: `Die ${q.index}: σ_d = ${fmt(q.sigmaD, 4)} MPa ≥ Y_f = ${fmt(q.YfExit, 4)} MPa — the wire would break at the exit of this die. Use more dies or anneal.` });
      }
    }
  }

  if (p.drawType === 'wire_tandem') {
    if (!warnings.some((w) => w.level === 'error')) {
      warnings.push({ level: 'info', message: `All ${p.passes} dies are feasible (σ_d < Y_f at every die exit).` });
    }
  } else if (sol.sigmaD >= sol.YfExit) {
    warnings.push({
      level: 'error',
      message: `σ_d = ${fmt(sol.sigmaD, 4)} MPa ≥ Y_f = ${fmt(sol.YfExit, 4)} MPa: the drawn ${tube ? 'tube' : 'rod'} would yield or break after the die. Reduce the reduction per pass (now ${fmt(sol.r * 100, 3)} %), improve lubrication or use several passes.`,
    });
  } else {
    warnings.push({
      level: 'info',
      message: `Pass is feasible: σ_d / Y_f = ${fmt(ratio * 100, 3)} % (< 100 %). Die pressure at the exit ≈ ${fmt(sol.pDieExit, 4)} MPa.`,
    });
  }
  if (tube) {
    warnings.push({
      level: 'info',
      message: 'Tube drawing: the rod formulas are applied to the annular areas (Φ uses the mean wall thickness). Treat the result as an estimate.',
    });
    const inside = INNER_TOOL[p.drawType ?? ''];
    if (inside) warnings.push({ level: 'info', message: inside });
  }

  return { ok: true, outputs, steps, warnings };
}

function charts(v: Values, m: Material): ChartSpec[] {
  const p = readDraw(v, m);
  const base = compute(v, m);
  if (!base.ok) return [];
  const sol = solveDrawing(p);
  const model = p.model ?? 'slab';
  const tube = isTube(p.drawType);

  const rs = linspace(0.03, 0.8, 70);
  const sigPts: [number, number][] = [];
  const yPts: [number, number][] = [];
  for (const r of rs) {
    const Af = sol.A0 * (1 - r);
    const Df = tube ? p.Df : p.D0 * Math.sqrt(1 - r);
    const s = solveDrawing(p, Df, p.alpha, 0, { A0: sol.A0, Af, D0: p.D0, Df });
    sigPts.push([r * 100, s.sigmaD]);
    yPts.push([r * 100, s.YfExit]);
  }

  const angleModel: DrawModel = model === 'redundant_kalp' ? 'redundant_kalp' : 'redundant_unit';
  const alphas = linspace(2, 40, 70);
  const totPts: [number, number][] = [];
  const fricPts: [number, number][] = [];
  const redPts: [number, number][] = [];
  for (const a of alphas) {
    const s = solveDrawing({ ...p, model: angleModel }, p.Df, a);
    totPts.push([a, s.sigmaD]);
    fricPts.push([a, s.sigmaIdeal + s.sigmaFricOnly]);
    redPts.push([a, s.sigmaIdeal * s.Phi]);
  }
  const cur = solveDrawing({ ...p, model: angleModel });

  return [
    {
      id: 'draw-stress-angle',
      title: 'Optimum Die Angle: Friction vs. Redundant Work',
      xLabel: 'Die half-angle α (°)',
      yLabel: 'Drawing stress (MPa)',
      series: [
        { label: 'Total σ_d = Φ Ȳ (1 + μ/α) ε', points: totPts },
        { label: 'Ideal + friction (falls with α)', points: fricPts, dashed: true },
        { label: 'Ideal + redundant work (rises with α)', points: redPts, dashed: true },
      ],
      marker: [p.alpha, cur.sigmaD],
    },
    {
      id: 'draw-stress-reduction',
      title: 'Drawing Stress vs. Area Reduction (Drawability Limit)',
      xLabel: 'Area reduction r (%)',
      yLabel: 'Stress (MPa)',
      series: [
        { label: `σ_d — ${MODEL_LABEL[model]}`, points: sigPts },
        { label: 'Flow stress of drawn product Y_f = Kεⁿ', points: yPts, dashed: true },
      ],
      marker: [sol.r * 100, sol.sigmaD],
    },
  ];
}

/** Full scale of the strain colours: the largest strain of the variant. */
const strainFull = (p: DrawParams, sol: DrawSolution, tan: { passes: PassResult[] } | null) => strainScale(p.anneal && tan ? sol.eps / tan.passes.length : sol.eps);

/** Axial sections of the drawing variants with the stress check, the stresses in the die and the live pulling force. */
function DrawingView({ values, material, progress, result }: ViewProps) {
  const [strain, setStrain] = useState(false);
  if (!result.ok) return <div className="view-empty">{tr('Set D_f < D₀ to run the wire/rod/tube drawing simulation.')}</div>;
  const p = readDraw(values, material);
  const sol = solveDrawing(p);
  const tan = p.drawType === 'wire_tandem' ? solveTandem(p) : null;
  const eMax = strainFull(p, sol, tan);
  const d = drawingDrawing(p, sol, tan, progress, { strain, eMax });
  return (
    <div className="proc-view">
      <Sheet W={W} H={d.H} view={d.view} scale={d.scale} pal={getMetalPalette(material, false)} shapes={d.shapes} label={`Drawing (${(p.drawType ?? 'wire_single').replace(/_/g, ' ')}) of ${material.name}: D0=${p.D0} mm drawn to Df=${p.Df} mm`} />
      {d.stages && <StageStrip stages={d.stages} progress={progress} />}
      <Hud items={[['Material', material.name], ...d.hud]} />
      <ContourBar show={strain} onToggle={() => setStrain((v) => !v)} current={`Homogeneous strain ε = ln(A₀/A_f) = ${fmt(sol.eps, 3)}`} max={eMax} />
    </div>
  );
}

export const drawingModule: ProcessModule = {
  id: 'drawing',
  name: 'Wire, Rod & Tube Drawing (Single, Tandem, Sinking, Fixed & Floating Plug)',
  category: 'bulk',
  chapter: 'Bulk Deformation',
  summary:
    'Area reduction r, true strain ε = ln(A₀/A_f) and average flow stress Ȳ; drawing stress by the ideal, ideal + friction (slab), ' +
    'friction + redundant work (Φ = 1 + 0.12 h/L or 0.88 + 0.12 h/L) and %-of-ideal-work formulas; drawing force F = σ_d A_f, power P = F v, ' +
    'die pressure at the exit and the drawability check σ_d < Y_f. Tandem drawing splits the strain over N dies with or without intermediate ' +
    'annealing and plans the number of passes; tube variants use annular areas.',
  inputs,
  materialProps: ['K', 'n'],
  defaultMaterial: 'ss304',
  starts: {
    tube_sinking: { values: { t0: 1.5, tf: 1.5 } }, // nothing inside, so the wall stays as it is
  },
  compute,
  duration: () => 10,
  charts,
  frame: (v, m, progress) => {
    const p = readDraw(v, m);
    return p.drawType === 'wire_tandem' ? {} : passProbe(p, solveDrawing(p), progress);
  },
  solid: (v, m, progress, opts) => {
    const p = readDraw(v, m);
    const sol = solveDrawing(p);
    const tan = p.drawType === 'wire_tandem' ? solveTandem(p) : null;
    return drawingSolid(p, sol, tan, progress, opts, strainFull(p, sol, tan));
  },
  practice: (op) => (op === 'wire_tandem' ? { facts: [{ label: 'True strain in every die', value: 'the same', for: ['sigmaD', 'F', 'Ptot'] }] } : {}),
  View: DrawingView,
};
