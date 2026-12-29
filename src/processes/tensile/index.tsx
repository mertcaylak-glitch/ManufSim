import { useState } from 'react';
import type {
  ChartSpec,
  ComputeResult,
  InputField,
  OutputValue,
  PracticeRule,
  ProcessModule,
  FrameProbe,
  Step,
  Values,
  ViewProps,
  Warning,
} from '../../core/types';
import { fmt, scaleEnergy, scaleForce, texNum, texQ, texScaled } from '../../core/format';
import { STRAIN_SCALE_MAX, getMetalPalette, strainScale } from '../../core/colormap';
import { lerp, linspace } from '../../core/numeric';
import { num, str, usesMaterial } from '../../core/values';
import type { Material, MaterialPropKey } from '../../materials/materials';
import type { Fill } from '../../core/shapes';
import { ContourBar } from '../../components/svg/ContourBar';
import { Hud, Sheet, StageStrip } from '../../components/svg/SceneView';
import { RATE_CYL, compressionDrawing, compressionScale, fitDrawing, fitScale, rateDrawing, rateScale, rawDrawing, readingDrawing, tensionDrawing, tensionScale, torsionDrawing, torsionScale, type Reading } from './draw';
import { brinellDrawing, vickersDrawing } from './drawHardness';
import { creepDrawing, creepScale, fatigueDrawing } from './drawTime';
import { W, type TestDrawing } from './plot';
import { barrelRadius, compressionFrame, creepFrame, fatigueFrame, hardnessFrame, readingFrame, rockwellFrame, tensionFrame, torsionFrame, vickersFrame, type CreepParams, type TensionFrame } from './scene';
import { testSolid, type TestSpec } from './solid';
import { tr } from '../../i18n';

/**
 * Mechanical behaviour of materials.
 *   σ = P/A0, e = Δl/l0, ε = ln(l/l0) = ln(A0/A), σ = Kεⁿ, n = ln(σ2/σ1)/ln(ε2/ε1), K = σ1/ε1ⁿ
 *   ε_neck = n, UTS = K nⁿ e⁻ⁿ, u = Kε^(n+1)/(n+1), %EL, %RA
 *   torsion τ = T/(2πr²t), γ = rφ/l, G = τ/γ;  Brinell HB = 2P/[πD(D − √(D² − d²))], UTS ≈ 3.5 HB, H ≈ 3Y (cold worked) / 5Y (annealed)
 *   strain-rate sensitivity σ = C ε̇ᵐ
 */

type TestType =
  | 'tensile'
  | 'point'
  | 'fit2'
  | 'fit_ls'
  | 'raw'
  | 'compression'
  | 'torsion'
  | 'hardness'
  | 'vickers_rockwell'
  | 'fatigue'
  | 'creep'
  | 'rate';
const TESTS: TestType[] = [
  'tensile',
  'point',
  'fit2',
  'fit_ls',
  'raw',
  'compression',
  'torsion',
  'hardness',
  'vickers_rockwell',
  'fatigue',
  'creep',
  'rate',
];

export interface TensileParams {
  testType?: TestType;
  d0: number;
  l0: number;
  lf: number;
  df: number;
  K: number;
  n: number;
  E: number;
  Y: number;
  nu: number;
  epsPre?: number;
}

/** Continuous elastic–plastic true-stress curve: σ = min(Eε, max(Y, Kεⁿ)). */
export function trueStress(p: Pick<TensileParams, 'K' | 'n' | 'E' | 'Y'>, eps: number): number {
  if (eps <= 0) return 0;
  return Math.min(p.E * 1000 * eps, Math.max(p.Y, p.K * Math.pow(eps, p.n)));
}

export interface TensileSolution {
  A0: number;
  A: number;
  Af: number;
  e: number;
  eps: number;
  sigmaTrue: number;
  sigmaEng: number;
  P: number;
  eElastic: number;
  lUnloaded: number;
  epsNeck: number;
  lNeck: number;
  sigmaTrueUTS: number;
  UTS: number;
  Pmax: number;
  u: number;
  uNeck: number;
  epsF: number;
  toughness: number;
  pctEL: number;
  pctRA: number;
}

/** Tension test with the power-law flow curve; `l` is the current gage length (defaults to the fracture length l_f). */
export function solveTensile(p: TensileParams, l = p.lf): TensileSolution {
  const A0 = (Math.PI * p.d0 * p.d0) / 4;
  const e = (l - p.l0) / p.l0;
  const eps = Math.log(l / p.l0);
  const epsNeck = p.n;
  const sigmaTrueUTS = p.K * Math.pow(p.n, p.n);
  const UTS = sigmaTrueUTS * Math.exp(-p.n);
  const sigmaUniform = trueStress(p, Math.min(eps, epsNeck));
  // Beyond necking the engineering curve falls (schematic): load ~ UTS·A0 decaying toward fracture.
  const sigmaEng = eps <= epsNeck ? sigmaUniform / (1 + e) : UTS * (1 - 0.35 * Math.pow((eps - epsNeck) / Math.max(0.2, 1 - epsNeck), 2));
  const sigmaTrue = eps <= epsNeck ? sigmaUniform : trueStress(p, eps);
  const A = A0 * (p.l0 / l);
  const Af = (Math.PI * p.df * p.df) / 4;
  const epsF = Math.log(A0 / Af);
  const eElastic = sigmaTrue / (p.E * 1000);
  return {
    A0,
    A,
    Af,
    e,
    eps,
    sigmaTrue,
    sigmaEng,
    P: Math.max(0, sigmaEng * A0),
    eElastic,
    lUnloaded: l - eElastic * l,
    epsNeck,
    lNeck: p.l0 * Math.exp(epsNeck),
    sigmaTrueUTS,
    UTS,
    Pmax: UTS * A0,
    u: eps > 0 ? (p.K * Math.pow(eps, p.n + 1)) / (p.n + 1) : 0,
    uNeck: (p.K * Math.pow(p.n, p.n + 1)) / (p.n + 1),
    epsF,
    toughness: epsF > 0 ? (p.K * Math.pow(epsF, p.n + 1)) / (p.n + 1) : 0,
    pctEL: ((p.lf - p.l0) / p.l0) * 100,
    pctRA: ((A0 - Af) / A0) * 100,
  };
}

/** K and n from two true-stress / true-strain points. */
export function fitFlowCurve(e1: number, s1: number, e2: number, s2: number) {
  const n = Math.log(s2 / s1) / Math.log(e2 / e1);
  return { n, K: s1 / Math.pow(e1, n) };
}

const testIs = (v: Values, ...t: TestType[]) => (t as string[]).includes(str(v, 'testType') || 'tensile');

const inputs: InputField[] = [
  {
    key: 'testType',
    label: 'Test / calculation',
    group: 'Test',
    kind: 'select',
    default: 'tensile',
    options: [
      { value: 'tensile', label: 'Tension test with the flow curve (K, n): UTS, %EL, %RA, toughness' },
      { value: 'point', label: 'One reading of load and / or length → stress, strain, elastic recovery' },
      { value: 'fit2', label: 'Flow curve from two load–length readings (find K and n)' },
      { value: 'fit_ls', label: 'Flow curve from true stress–strain points (2 points, or 3–4 by least squares)' },
      { value: 'raw', label: 'Raw tension-test record → E, Y, UTS, K, n, fracture' },
      { value: 'compression', label: 'Compression (upsetting) test of a cylinder' },
      { value: 'torsion', label: 'Torsion test of a thin-walled tube (τ, γ, G)' },
      { value: 'hardness', label: 'Brinell hardness & hardness–strength relations' },
      { value: 'vickers_rockwell', label: 'Vickers (136° diamond) & Rockwell C hardness' },
      { value: 'fatigue', label: 'Fatigue S–N curve & endurance limit (cycles to failure)' },
      { value: 'creep', label: 'High-temperature creep curve (Stages I, II, III & steady rate)' },
      { value: 'rate', label: 'Strain-rate sensitivity σ = C ε̇ᵐ from two tests' },
    ],
  },
  { key: 'd0', label: 'Initial diameter', symbol: 'd_0', unit: 'mm', group: 'Specimen', kind: 'number', min: 0.01, max: 1000, default: 12.8, showIf: (v) => testIs(v, 'tensile', 'point', 'fit2', 'raw', 'compression') },
  { key: 'l0', label: 'Initial gage length', symbol: 'l_0', unit: 'mm', group: 'Specimen', kind: 'number', min: 0.01, max: 5000, default: 50, showIf: (v) => testIs(v, 'tensile', 'point', 'fit2', 'raw') },
  { key: 'lf', label: 'Gage length after fracture', symbol: 'l_f', unit: 'mm', group: 'Specimen', kind: 'number', min: 0.01, max: 20000, default: 68, help: 'Broken pieces fitted together.', showIf: (v) => testIs(v, 'tensile', 'raw') },
  { key: 'df', label: 'Neck diameter at fracture', symbol: 'd_f', unit: 'mm', group: 'Specimen', kind: 'number', min: 0.001, max: 1000, default: 9.0, showIf: (v) => testIs(v, 'tensile', 'raw') },
  { key: 'epsPre', label: 'Prior cold work (true strain, 0 = annealed)', symbol: '\\varepsilon_{\\text{pre}}', group: 'Specimen', kind: 'number', min: 0, max: 5, default: 0, help: 'Yield strength after cold work ≈ K ε_preⁿ; remaining uniform strain ≈ n − ε_pre.', showIf: (v) => testIs(v, 'tensile') },
  // two readings
  { key: 'Pr', label: 'Load (0 = unknown)', symbol: 'P', unit: 'kN', group: 'Reading', kind: 'number', min: 0, max: 1e6, default: 45, help: '1 kN = 1000 N.', showIf: (v) => testIs(v, 'point') },
  { key: 'lr', label: 'Length at the reading (0 = unknown)', symbol: 'l', unit: 'mm', group: 'Reading', kind: 'number', min: 0, max: 20000, default: 55, showIf: (v) => testIs(v, 'point') },
  { key: 'nInc', label: 'Equal length steps for the sum of Δl/l', symbol: 'N', group: 'Reading', kind: 'number', min: 1, max: 200, step: 1, default: 5, help: 'Adding the small engineering strains step by step approaches the true strain.', showIf: (v) => testIs(v, 'point') && num(v, 'lr') > 0 },

  { key: 'P1', label: 'Reading 1: load', symbol: 'P_1', unit: 'kN', group: 'Readings (uniform elongation)', kind: 'number', min: 0.0001, max: 1e6, default: 31.6, showIf: (v) => testIs(v, 'fit2') },
  { key: 'l1', label: 'Reading 1: gage length', symbol: 'l_1', unit: 'mm', group: 'Readings (uniform elongation)', kind: 'number', min: 0.01, max: 20000, default: 55, showIf: (v) => testIs(v, 'fit2') },
  { key: 'P2', label: 'Reading 2: load', symbol: 'P_2', unit: 'kN', group: 'Readings (uniform elongation)', kind: 'number', min: 0.0001, max: 1e6, default: 43.9, showIf: (v) => testIs(v, 'fit2') },
  { key: 'l2', label: 'Reading 2: gage length', symbol: 'l_2', unit: 'mm', group: 'Readings (uniform elongation)', kind: 'number', min: 0.01, max: 20000, default: 65, showIf: (v) => testIs(v, 'fit2') },
  // raw record
  { key: 'Pel', label: 'Elastic range: load', symbol: 'P_{\\text{el}}', unit: 'kN', group: 'Test Record', kind: 'number', min: 0.0001, max: 1e6, default: 20, showIf: (v) => testIs(v, 'raw') },
  { key: 'dlel', label: 'Elastic range: elongation at that load', symbol: '\\Delta l_{\\text{el}}', unit: 'mm', group: 'Test Record', kind: 'number', min: 1e-6, max: 100, default: 0.0407, showIf: (v) => testIs(v, 'raw') },
  { key: 'Py', label: 'Load at 0.2 % offset', symbol: 'P_y', unit: 'kN', group: 'Test Record', kind: 'number', min: 0.0001, max: 1e6, default: 30.7, showIf: (v) => testIs(v, 'raw') },
  { key: 'Pmax', label: 'Maximum load', symbol: 'P_{\\max}', unit: 'kN', group: 'Test Record', kind: 'number', min: 0.0001, max: 1e6, default: 42.3, showIf: (v) => testIs(v, 'raw') },
  { key: 'lu', label: 'Gage length at maximum load', symbol: 'l_u', unit: 'mm', group: 'Test Record', kind: 'number', min: 0.01, max: 20000, default: 62.3, showIf: (v) => testIs(v, 'raw') },
  { key: 'Pf', label: 'Load at fracture', symbol: 'P_f', unit: 'kN', group: 'Test Record', kind: 'number', min: 0, max: 1e6, default: 30, showIf: (v) => testIs(v, 'raw') },
  // compression
  { key: 'hc0', label: 'Initial height', symbol: 'h_0', unit: 'mm', group: 'Compression', kind: 'number', min: 0.01, max: 5000, default: 45, showIf: (v) => testIs(v, 'compression') },
  { key: 'hcf', label: 'Final height', symbol: 'h_f', unit: 'mm', group: 'Compression', kind: 'number', min: 0.001, max: 5000, default: 30, showIf: (v) => testIs(v, 'compression') },
  { key: 'muC', label: 'Platen friction (0 = well lubricated)', symbol: '\\mu', group: 'Compression', kind: 'number', min: 0, max: 1, default: 0, showIf: (v) => testIs(v, 'compression') },
  // torsion
  { key: 'rT', label: 'Mean radius of the tube', symbol: 'r', unit: 'mm', group: 'Torsion', kind: 'number', min: 0.01, max: 1000, default: 15, showIf: (v) => testIs(v, 'torsion') },
  { key: 'tT', label: 'Wall thickness (gage section)', symbol: 't', unit: 'mm', group: 'Torsion', kind: 'number', min: 0.001, max: 100, default: 1.5, showIf: (v) => testIs(v, 'torsion') },
  { key: 'lT', label: 'Gage length', symbol: 'l', unit: 'mm', group: 'Torsion', kind: 'number', min: 0.01, max: 5000, default: 50, showIf: (v) => testIs(v, 'torsion') },
  { key: 'Tq', label: 'Torque (elastic range)', symbol: 'T', unit: 'N·m', group: 'Torsion', kind: 'number', min: 0.0001, max: 1e7, default: 120, showIf: (v) => testIs(v, 'torsion') },
  { key: 'phiT', label: 'Angle of twist at that torque', symbol: '\\phi', unit: '°', group: 'Torsion', kind: 'number', min: 1e-6, max: 100000, default: 0.41, showIf: (v) => testIs(v, 'torsion') },
  { key: 'turnsF', label: 'Turns at fracture (0 = not given)', symbol: 'N_f', group: 'Torsion', kind: 'number', min: 0, max: 1000, default: 2, showIf: (v) => testIs(v, 'torsion') },
  // hardness
  { key: 'Dball', label: 'Ball (indenter) diameter', symbol: 'D', unit: 'mm', group: 'Brinell Test', kind: 'number', min: 0.1, max: 50, default: 10, showIf: (v) => testIs(v, 'hardness') },
  { key: 'Pkg', label: 'Load', symbol: 'P', unit: 'kg', group: 'Brinell Test', kind: 'number', min: 0.1, max: 10000, default: 3000, showIf: (v) => testIs(v, 'hardness') },
  { key: 'dInd', label: 'Indentation diameter', symbol: 'd', unit: 'mm', group: 'Brinell Test', kind: 'number', min: 0.001, max: 50, default: 4.2, showIf: (v) => testIs(v, 'hardness') },
  { key: 'HBtarget', label: 'Hardness to convert to an indentation', symbol: '\\text{HB}^*', group: 'Brinell Test', kind: 'number', min: 1, max: 1000, default: 300, showIf: (v) => testIs(v, 'hardness') },
  { key: 'Ymeas', label: 'Measured yield strength (0 = not given)', symbol: 'Y_{\\text{test}}', unit: 'MPa', group: 'Brinell Test', kind: 'number', min: 0, max: 5000, default: 640, help: 'Compared with the annealed (H ≈ 5Y) and cold-worked (H ≈ 3Y) estimates.', showIf: (v) => testIs(v, 'hardness') },
  // least-squares multi-point fit
  { key: 'fe1', label: 'Point 1: true strain', symbol: '\\varepsilon_1', group: 'Flow-Curve Data Points (ln σ = ln K + n ln ε)', kind: 'number', min: 1e-4, max: 2, default: 0.01, showIf: (v) => testIs(v, 'fit_ls') },
  { key: 'fs1', label: 'Point 1: true stress', symbol: '\\sigma_1', unit: 'MPa', group: 'Flow-Curve Data Points (ln σ = ln K + n ln ε)', kind: 'number', min: 1, max: 5000, default: 298.416, showIf: (v) => testIs(v, 'fit_ls') },
  { key: 'fe2', label: 'Point 2: true strain', symbol: '\\varepsilon_2', group: 'Flow-Curve Data Points (ln σ = ln K + n ln ε)', kind: 'number', min: 1e-4, max: 2, default: 0.06, showIf: (v) => testIs(v, 'fit_ls') },
  { key: 'fs2', label: 'Point 2: true stress', symbol: '\\sigma_2', unit: 'MPa', group: 'Flow-Curve Data Points (ln σ = ln K + n ln ε)', kind: 'number', min: 1, max: 5000, default: 359.031, showIf: (v) => testIs(v, 'fit_ls') },
  { key: 'fe3', label: 'Point 3: true strain (0 = only two points)', symbol: '\\varepsilon_3', group: 'Flow-Curve Data Points (ln σ = ln K + n ln ε)', kind: 'number', min: 0, max: 2, default: 0.1, showIf: (v) => testIs(v, 'fit_ls') },
  { key: 'fs3', label: 'Point 3: true stress', symbol: '\\sigma_3', unit: 'MPa', group: 'Flow-Curve Data Points (ln σ = ln K + n ln ε)', kind: 'number', min: 1, max: 5000, default: 369.14, showIf: (v) => testIs(v, 'fit_ls') && num(v, 'fe3') > 0 },
  { key: 'fe4', label: 'Point 4: true strain (0 = omit 4th point)', symbol: '\\varepsilon_4', group: 'Flow-Curve Data Points (ln σ = ln K + n ln ε)', kind: 'number', min: 0, max: 2, default: 0, showIf: (v) => testIs(v, 'fit_ls') && num(v, 'fe3') > 0 },
  { key: 'fs4', label: 'Point 4: true stress', symbol: '\\sigma_4', unit: 'MPa', group: 'Flow-Curve Data Points (ln σ = ln K + n ln ε)', kind: 'number', min: 1, max: 5000, default: 400, showIf: (v) => testIs(v, 'fit_ls') && num(v, 'fe3') > 0 && num(v, 'fe4') > 0 },
  // Vickers & Rockwell
  { key: 'Pv', label: 'Vickers test load', symbol: 'P', unit: 'kgf', group: 'Vickers & Rockwell', kind: 'number', min: 0.01, max: 120, default: 10, showIf: (v) => testIs(v, 'vickers_rockwell') },
  { key: 'd1v', label: 'Mean indentation diagonal', symbol: 'd', unit: 'mm', group: 'Vickers & Rockwell', kind: 'number', min: 0.01, max: 5, default: 0.42, help: '136° diamond pyramid: HV = 1.854 P / d².', showIf: (v) => testIs(v, 'vickers_rockwell') },
  { key: 'HRCin', label: 'Rockwell C hardness (for depth check)', symbol: '\\text{HRC}', group: 'Vickers & Rockwell', kind: 'number', min: 20, max: 70, default: 40, help: 'Major load 150 kgf; each HRC point = 0.002 mm depth increment.', showIf: (v) => testIs(v, 'vickers_rockwell') },
  // Fatigue S-N
  { key: 'N1f', label: 'Reference 1: cycles', symbol: 'N_1', group: 'S–N Fatigue Data', kind: 'number', min: 10, max: 1e9, default: 100000, showIf: (v) => testIs(v, 'fatigue') },
  { key: 'S1f', label: 'Reference 1: stress amplitude', symbol: '\\sigma_1', unit: 'MPa', group: 'S–N Fatigue Data', kind: 'number', min: 1, max: 3000, default: 250, showIf: (v) => testIs(v, 'fatigue') },
  { key: 'N2f', label: 'Reference 2: cycles', symbol: 'N_2', group: 'S–N Fatigue Data', kind: 'number', min: 100, max: 1e10, default: 10000000, showIf: (v) => testIs(v, 'fatigue') },
  { key: 'S2f', label: 'Reference 2: stress amplitude', symbol: '\\sigma_2', unit: 'MPa', group: 'S–N Fatigue Data', kind: 'number', min: 1, max: 3000, default: 200, showIf: (v) => testIs(v, 'fatigue') },
  { key: 'Sef', label: 'Endurance limit (infinite life threshold)', symbol: '\\sigma_e', unit: 'MPa', group: 'S–N Fatigue Data', kind: 'number', min: 1, max: 2000, default: 193, showIf: (v) => testIs(v, 'fatigue') },
  { key: 'Sqf', label: 'Applied stress amplitude (find lifetime N_f)', symbol: '\\sigma_q', unit: 'MPa', group: 'S–N Fatigue Data', kind: 'number', min: 1, max: 3000, default: 230, showIf: (v) => testIs(v, 'fatigue') },
  { key: 'Nqf', label: 'Target cycles (find allowable stress)', symbol: 'N_q', group: 'S–N Fatigue Data', kind: 'number', min: 10, max: 1e10, default: 1000000, showIf: (v) => testIs(v, 'fatigue') },
  // Creep
  { key: 'Tc', label: 'Test temperature', symbol: 'T', unit: '°C', group: 'Creep Test Parameters', kind: 'number', min: 20, max: 2000, default: 650, showIf: (v) => testIs(v, 'creep') },
  { key: 'sigmaC', label: 'Constant tensile stress', symbol: '\\sigma_c', unit: 'MPa', group: 'Creep Test Parameters', kind: 'number', min: 1, max: 1000, default: 120, showIf: (v) => testIs(v, 'creep') },
  { key: 'eps0c', label: 'Instantaneous strain on loading', symbol: '\\varepsilon_0', group: 'Creep Test Parameters', kind: 'number', min: 0.0001, max: 0.2, default: 0.004, showIf: (v) => testIs(v, 'creep') },
  { key: 'eps1c', label: 'Primary creep transient amplitude', symbol: '\\varepsilon_{\\text{tr}}', group: 'Creep Test Parameters', kind: 'number', min: 0.0005, max: 0.2, default: 0.012, showIf: (v) => testIs(v, 'creep') },
  { key: 'tau1c', label: 'Primary transient time constant', symbol: '\\tau_1', unit: 'h', group: 'Creep Test Parameters', kind: 'number', min: 0.5, max: 500, default: 15, showIf: (v) => testIs(v, 'creep') },
  { key: 'epsDotMin', label: 'Steady-state (Stage II) creep rate', symbol: '\\dot{\\varepsilon}_s', unit: '1/h', group: 'Creep Test Parameters', kind: 'number', min: 1e-6, max: 0.1, default: 0.0008, showIf: (v) => testIs(v, 'creep') },
  { key: 'tRupt', label: 'Rupture time', symbol: 't_r', unit: 'h', group: 'Creep Test Parameters', kind: 'number', min: 5, max: 50000, default: 200, showIf: (v) => testIs(v, 'creep') },
  // strain rate
  { key: 'r1', label: 'Test 1: strain rate', symbol: '\\dot{\\varepsilon}_1', unit: '1/s', group: 'Strain-Rate Tests', kind: 'number', min: 1e-9, max: 1e6, default: 0.1, showIf: (v) => testIs(v, 'rate') },
  { key: 's1', label: 'Test 1: flow stress', symbol: '\\sigma_1', unit: 'MPa', group: 'Strain-Rate Tests', kind: 'number', min: 1e-6, max: 1e5, default: 30, showIf: (v) => testIs(v, 'rate') },
  { key: 'r2', label: 'Test 2: strain rate', symbol: '\\dot{\\varepsilon}_2', unit: '1/s', group: 'Strain-Rate Tests', kind: 'number', min: 1e-9, max: 1e6, default: 10, showIf: (v) => testIs(v, 'rate') },
  { key: 's2', label: 'Test 2: flow stress', symbol: '\\sigma_2', unit: 'MPa', group: 'Strain-Rate Tests', kind: 'number', min: 1e-6, max: 1e5, default: 60, showIf: (v) => testIs(v, 'rate') },
  { key: 'r3', label: 'Predict at strain rate', symbol: '\\dot{\\varepsilon}_3', unit: '1/s', group: 'Strain-Rate Tests', kind: 'number', min: 1e-9, max: 1e6, default: 100, showIf: (v) => testIs(v, 'rate') },
];

function materialProps(v: Values): MaterialPropKey[] {
  if (testIs(v, 'tensile')) return ['K', 'n', 'Y', 'E'];
  if (testIs(v, 'point')) return num(v, 'Pr') > 0 ? ['Y', 'UTS', 'E'] : [];
  if (testIs(v, 'compression')) return ['K', 'n'];
  if (testIs(v, 'torsion')) return ['E'];
  if (testIs(v, 'creep')) return ['Tm'];
  return [];
}

/** Points entered for the flow-curve fit: [ε, σ]. */
const fitPoints = (v: Values): [number, number][] =>
  [1, 2, 3, 4].filter((i) => i < 3 || (num(v, 'fe3') > 0 && num(v, `fe${i}`) > 0)).map((i) => [num(v, `fe${i}`), num(v, `fs${i}`)]);

/** One reading of load and / or length. */
function readReading(v: Values, p: TensileParams, UTS: number) {
  const A0 = (Math.PI * p.d0 * p.d0) / 4;
  const S = (num(v, 'Pr') * 1000) / A0;
  const l = num(v, 'lr');
  const lKnown = l > 0;
  const plastic = S > p.Y;
  const E = p.E * 1000;
  // true stress needs the current area, i.e. the length
  const e = lKnown ? l / p.l0 - 1 : NaN;
  const sigma = lKnown ? S * (1 + e) : S;
  const eEl = sigma / E;
  // without a measured length: elastic stretch, or a schematic 6 % when the bar yields
  const lDraw = lKnown ? l : p.l0 * (1 + (plastic ? 0.06 : S / E));
  const lPerm = S > 0 ? (plastic ? lDraw * (1 - eEl) : lKnown ? Math.max(p.l0, l * (1 - eEl)) : p.l0) : lDraw;
  const N = Math.max(1, Math.round(num(v, 'nInc')));
  const steps = linspace(p.l0, lDraw, N + 1);
  return { A0, S, l, lKnown, plastic, e, sigma, eEl, lDraw, lPerm, steps, E: p.E, Y: p.Y, UTS };
}

function readTensile(v: Values, m: Material): TensileParams {
  return {
    testType: (TESTS as string[]).includes(str(v, 'testType')) ? (str(v, 'testType') as TestType) : 'tensile',
    d0: num(v, 'd0'),
    l0: num(v, 'l0'),
    lf: num(v, 'lf'),
    df: num(v, 'df'),
    K: m.K,
    n: m.n,
    E: m.E,
    Y: m.Y,
    nu: m.nu,
    epsPre: num(v, 'epsPre') || 0,
  };
}

type Done = (outputs: OutputValue[]) => ComputeResult;

function computeTensile(p: TensileParams, steps: Step[], warnings: Warning[], done: Done, fail: (m: string) => ComputeResult) {
  if (!(p.lf > p.l0)) return fail('The gage length after fracture l_f must be larger than l₀.');
  if (!(p.df < p.d0)) return fail('The neck diameter d_f must be smaller than d₀.');
  const s = solveTensile(p);
  const Pmax = scaleForce(s.Pmax);
  const lU = s.lNeck;
  const dlEl = (s.sigmaTrueUTS / (p.E * 1000)) * lU;
  steps.push({
    title: '1. Ductility: elongation & reduction of area',
    tex:
      `A_0 = \\frac{\\pi d_0^2}{4} = ${texQ(s.A0, 'mm^2')}, \\qquad A_f = \\frac{\\pi d_f^2}{4} = ${texQ(s.Af, 'mm^2')}\\\\` +
      `\\%\\text{EL} = \\frac{l_f - l_0}{l_0}\\times 100 = \\frac{${texNum(p.lf)} - ${texNum(p.l0)}}{${texNum(p.l0)}}\\times 100 = ${texQ(s.pctEL, '\\%')}, \\qquad ` +
      `\\%\\text{RA} = \\frac{A_0 - A_f}{A_0}\\times 100 = ${texQ(s.pctRA, '\\%')}`,
  });
  steps.push({
    title: '2. True strain at fracture (from the areas)',
    tex: `\\varepsilon_f = \\ln\\frac{A_0}{A_f} = 2\\ln\\frac{d_0}{d_f} = 2\\ln\\frac{${texNum(p.d0)}}{${texNum(p.df)}} = ${texNum(s.epsF)} \\qquad (\\ln\\tfrac{l_f}{l_0} = ${texNum(Math.log(p.lf / p.l0))}\\text{ would underestimate it})`,
    note: 'After necking the strain concentrates in the neck, so the lengths only give an average.',
  });
  steps.push({
    title: '3. Necking & ultimate tensile strength (Considère)',
    tex:
      `\\varepsilon_{\\text{neck}} = n = ${texNum(p.n)}, \\qquad \\sigma_{\\text{true,UTS}} = K n^n = ${texNum(p.K)}\\times ${texNum(p.n)}^{${texNum(p.n)}} = ${texQ(s.sigmaTrueUTS, 'MPa')}\\\\` +
      `\\text{UTS} = K n^n e^{-n} = ${texQ(s.UTS, 'MPa')}, \\qquad P_{\\max} = \\text{UTS}\\,A_0 = ${texScaled(Pmax)}, \\qquad l_{\\text{neck}} = l_0 e^n = ${texQ(lU, 'mm')}`,
  });
  steps.push({
    title: '4. Specific energy to necking & toughness',
    tex:
      `u = \\int_0^{\\varepsilon_1} K\\varepsilon^n\\,d\\varepsilon = \\frac{K\\varepsilon_1^{n+1}}{n+1}\\\\` +
      `u_{\\text{neck}} = \\frac{${texNum(p.K)}\\times ${texNum(p.n)}^{${texNum(p.n + 1)}}}{${texNum(p.n + 1)}} = ${texQ(s.uNeck, 'MJ/m^3')}, \\qquad ` +
      `\\text{toughness} = \\frac{${texNum(p.K)}\\times ${texNum(s.epsF)}^{${texNum(p.n + 1)}}}{${texNum(p.n + 1)}} = ${texQ(s.toughness, 'MJ/m^3')}`,
    note: 'Assumes the flow curve holds up to fracture. 1 MPa = 1 MJ/m³.',
  });
  steps.push({
    title: '5. Elastic recovery if unloaded at maximum load',
    tex: `\\Delta l_{\\text{el}} = \\frac{\\sigma_{\\text{true,UTS}}}{E}\\,l_{\\text{neck}} = \\frac{${texNum(s.sigmaTrueUTS)}}{${texNum(p.E * 1000)}}\\times ${texNum(lU)} = ${texQ(dlEl, 'mm')} \\implies l_{\\text{perm}} = ${texQ(lU - dlEl, 'mm')}`,
    note: `With engineering values (UTS/E × l): ${fmt((s.UTS / (p.E * 1000)) * lU, 3)} mm — state which approach you use.`,
  });
  const outputs: OutputValue[] = [
    { key: 'el', label: 'Elongation', symbol: '\\%\\text{EL}', value: s.pctEL, unit: '%', primary: true },
    { key: 'ra', label: 'Reduction of area', symbol: '\\%\\text{RA}', value: s.pctRA, unit: '%', primary: true },
    { key: 'epsF', label: 'True strain at fracture', symbol: '\\varepsilon_f', value: s.epsF },
    { key: 'sigU', label: 'True stress at necking', symbol: '\\sigma_{\\text{true,UTS}}', value: s.sigmaTrueUTS, unit: 'MPa' },
    { key: 'UTS', label: 'Ultimate tensile strength', symbol: '\\text{UTS}', value: s.UTS, unit: 'MPa', primary: true },
    { key: 'Pmax', label: 'Maximum load', symbol: 'P_{\\max}', value: Pmax.value, unit: Pmax.unit, primary: true },
    { key: 'uN', label: 'Specific energy to necking', symbol: 'u_{\\text{neck}}', value: s.uNeck, unit: 'MJ/m³' },
    { key: 'tough', label: 'Toughness (to fracture)', symbol: 'u_f', value: s.toughness, unit: 'MJ/m³' },
    { key: 'lneck', label: 'Gage length at necking', symbol: 'l_{\\text{neck}}', value: lU, unit: 'mm' },
  ];
  if ((p.epsPre ?? 0) > 0) {
    const Ycw = p.K * Math.pow(p.epsPre as number, p.n);
    const left = p.n - (p.epsPre as number);
    steps.push({
      title: '6. Effect of prior cold work',
      tex: `Y \\approx K\\varepsilon_{\\text{pre}}^n = ${texNum(p.K)}\\times ${texNum(p.epsPre as number)}^{${texNum(p.n)}} = ${texQ(Ycw, 'MPa')}, \\qquad ${left > 0 ? `\\varepsilon_{u,\\text{left}} \\approx n - \\varepsilon_{\\text{pre}} = ${texNum(left)}` : '\\varepsilon_{\\text{pre}} \\ge n \\implies \\varepsilon_{u,\\text{left}} \\approx 0'}`,
    });
    outputs.push(
      { key: 'Ycw', label: 'Yield strength after cold work', symbol: 'Y_{\\text{cw}}', value: Ycw, unit: 'MPa' },
      { key: 'left', label: 'Remaining uniform strain', symbol: '\\varepsilon_{u,\\text{left}}', value: Math.max(0, left) },
    );
    if (left <= 0) warnings.push({ level: 'warn', message: 'The prior strain already exceeds n: the bar would neck almost immediately in tension (little ductility left).' });
  }
  if (s.epsF < p.n) warnings.push({ level: 'warn', message: `ε_f = ${fmt(s.epsF, 3)} < n = ${fmt(p.n, 3)}: the inputs imply fracture before necking (check d_f).` });
  return done(outputs);
}

function computeReading(v: Values, p: TensileParams, m: Material, steps: Step[], warnings: Warning[], done: Done, fail: (m: string) => ComputeResult) {
  const q = readReading(v, p, m.UTS);
  if (!(q.S > 0) && !q.lKnown) return fail('Enter the load, the length or both.');
  if (q.lKnown && !(q.l > p.l0)) return fail('The length at the reading must be larger than l₀.');
  const outputs: OutputValue[] = [];
  if (q.S > 0) {
    steps.push({
      title: 'Engineering stress and state of the bar',
      tex:
        `A_0 = \\frac{\\pi d_0^2}{4} = ${texQ(q.A0, 'mm^2')}, \\qquad S = \\frac{P}{A_0} = \\frac{${texNum(num(v, 'Pr') * 1000)}}{${texNum(q.A0)}} = ${texQ(q.S, 'MPa')}\\\\` +
        (q.S >= m.UTS
          ? `S = ${texQ(q.S, 'MPa')} \\ge \\text{UTS} = ${texQ(m.UTS, 'MPa')} \\implies \\text{the bar necks and breaks}`
          : q.plastic
            ? `Y = ${texQ(p.Y, 'MPa')} < S < \\text{UTS} = ${texQ(m.UTS, 'MPa')} \\implies \\text{plastic deformation}`
            : `S \\le Y = ${texQ(p.Y, 'MPa')} \\implies \\text{elastic only}`),
    });
    outputs.push({ key: 'S', label: 'Engineering stress', symbol: 'S', value: q.S, unit: 'MPa', primary: true });
    if (q.S >= m.UTS) warnings.push({ level: 'warn', message: `S = ${fmt(q.S, 4)} MPa reaches the tensile strength ${fmt(m.UTS, 4)} MPa: the bar cannot carry this load.` });
    else warnings.push({ level: 'info', message: q.plastic ? `Plastic deformation: S = ${fmt(q.S, 4)} MPa > Y = ${fmt(p.Y, 4)} MPa.` : `Elastic: S = ${fmt(q.S, 4)} MPa ≤ Y = ${fmt(p.Y, 4)} MPa, the bar returns to l₀.` });
  }
  if (q.lKnown) {
    const eps = Math.log(q.l / p.l0);
    const parts = q.steps.slice(1).map((l, i) => (l - q.steps[i]) / q.steps[i]);
    const sum = parts.reduce((a, b) => a + b, 0);
    const show = parts.length <= 8 ? parts.map((x) => texNum(x)).join(' + ') : `${texNum(parts[0])} + \\dots + ${texNum(parts[parts.length - 1])}`;
    steps.push({
      title: 'Engineering and true strain',
      tex: `e = \\frac{l - l_0}{l_0} = \\frac{${texNum(q.l)} - ${texNum(p.l0)}}{${texNum(p.l0)}} = ${texNum(q.e)}, \\qquad \\varepsilon = \\ln\\frac{l}{l_0} = ${texNum(eps)}`,
    });
    steps.push({
      title: `Sum of the engineering strains in ${parts.length} length step${parts.length > 1 ? 's' : ''} of ${fmt((q.l - p.l0) / parts.length, 4)} mm`,
      tex: `\\sum\\frac{\\Delta l_i}{l_{i-1}} = ${show} = ${texNum(sum)}`,
      note: 'Each step refers to the current length. The smaller the steps, the closer the sum comes to ε = ∫dl/l = ln(l/l₀): this is what "true" strain means.',
    });
    steps.push({
      title: 'Length after compression to the same strain',
      tex:
        `\\varepsilon = -${texNum(eps)}: \\; l = l_0 e^{-\\varepsilon} = ${texQ(p.l0 * Math.exp(-eps), 'mm')}, \\qquad ` +
        (q.e < 1 ? `e = -${texNum(q.e)}: \\; l = l_0(1 - e) = ${texQ(p.l0 * (1 - q.e), 'mm')}` : `e = -${texNum(q.e)}: \\; l = l_0(1 - e) \\le 0 \\;\\text{(impossible)}`),
      note: 'True strains of tension and compression are symmetric (l₀ → 2l₀ and l₀ → l₀/2), engineering strains are not.',
    });
    outputs.push(
      { key: 'e', label: 'Engineering strain', symbol: 'e', value: q.e, primary: true },
      { key: 'eps', label: 'True strain', symbol: '\\varepsilon', value: eps, primary: true },
      { key: 'sum', label: `Sum of ${parts.length} step strains`, symbol: '\\sum\\Delta l/l', value: sum },
      { key: 'lc', label: 'Length compressed to the same true strain', symbol: 'l_{-\\varepsilon}', value: p.l0 * Math.exp(-eps), unit: 'mm' },
    );
    if (q.S > 0) {
      steps.push({
        title: 'True stress (volume constancy)',
        tex: `A = A_0\\frac{l_0}{l} = ${texQ((q.A0 * p.l0) / q.l, 'mm^2')}, \\qquad \\sigma = \\frac{P}{A} = S(1 + e) = ${texQ(q.sigma, 'MPa')}`,
      });
      outputs.push({ key: 'sigma', label: 'True stress', symbol: '\\sigma', value: q.sigma, unit: 'MPa' });
      if (!q.plastic && q.e > 3 * (q.S / (p.E * 1000))) warnings.push({ level: 'warn', message: `The stress is below Y, but e = ${fmt(q.e, 3)} is far more than the elastic strain S/E = ${fmt(q.S / (p.E * 1000), 3)}: check Y, the load or the length.` });
    }
  }
  if (q.S > 0) {
    const s = q.lKnown ? '\\sigma' : 'S';
    steps.push({
      title: 'Elastic recovery after unloading',
      tex:
        `e_{\\text{el}} = \\frac{${s}}{E} = \\frac{${texNum(q.sigma)}}{${texNum(p.E * 1000)}} = ${texNum(q.eEl)}, \\qquad \\Delta l_{\\text{el}} = e_{\\text{el}}\\,${q.lKnown ? 'l' : 'l_0'} = ${texQ(q.eEl * (q.lKnown ? q.l : p.l0), 'mm')}` +
        (q.lKnown && q.plastic ? ` \\implies l_{\\text{perm}} = ${texQ(q.lPerm, 'mm')}` : ''),
      note: `Unloading follows a line parallel to the elastic line.${q.lKnown ? ` With the engineering stress: S/E = ${fmt(q.S / (p.E * 1000), 4)}.` : ''}`,
    });
    outputs.push(
      { key: 'eEl', label: 'Elastic recovery (strain)', symbol: 'e_{\\text{el}}', value: q.eEl, primary: true },
      { key: 'dlEl', label: 'Elastic recovery (length)', symbol: '\\Delta l_{\\text{el}}', value: q.eEl * (q.lKnown ? q.l : p.l0), unit: 'mm' },
    );
    if (q.lKnown && q.plastic) outputs.push({ key: 'lperm', label: 'Permanent length', symbol: 'l_{\\text{perm}}', value: q.lPerm, unit: 'mm' });
  }
  return done(outputs);
}

function computeFit2(v: Values, p: TensileParams, steps: Step[], warnings: Warning[], done: Done, fail: (m: string) => ComputeResult) {
  const P1 = num(v, 'P1') * 1000;
  const P2 = num(v, 'P2') * 1000;
  const l1 = num(v, 'l1');
  const l2 = num(v, 'l2');
  if (!(l1 > p.l0 && l2 > l1)) return fail('Use two readings in the plastic range with l₀ < l₁ < l₂.');
  if (!(P2 > P1)) return fail('In the uniform-elongation range the load must still rise (P₂ > P₁).');
  const A0 = (Math.PI * p.d0 * p.d0) / 4;
  const A1 = (A0 * p.l0) / l1;
  const A2 = (A0 * p.l0) / l2;
  const s1 = P1 / A1;
  const s2 = P2 / A2;
  const e1 = Math.log(l1 / p.l0);
  const e2 = Math.log(l2 / p.l0);
  const { n, K } = fitFlowCurve(e1, s1, e2, s2);
  const UTS = K * Math.pow(n, n) * Math.exp(-n);
  steps.push({
    title: '1. True stress & true strain at both readings (volume constancy)',
    tex:
      `A_0 = ${texQ(A0, 'mm^2')}, \\qquad A_i = A_0\\frac{l_0}{l_i}, \\qquad \\sigma_i = \\frac{P_i}{A_i}, \\qquad \\varepsilon_i = \\ln\\frac{l_i}{l_0}\\\\` +
      `\\varepsilon_1 = ${texNum(e1)}, \\; A_1 = ${texQ(A1, 'mm^2')}, \\; \\sigma_1 = ${texQ(s1, 'MPa')}\\\\` +
      `\\varepsilon_2 = ${texNum(e2)}, \\; A_2 = ${texQ(A2, 'mm^2')}, \\; \\sigma_2 = ${texQ(s2, 'MPa')}`,
  });
  steps.push({
    title: '2. Flow-curve constants',
    tex: `n = \\frac{\\ln(\\sigma_2/\\sigma_1)}{\\ln(\\varepsilon_2/\\varepsilon_1)} = \\frac{\\ln(${texNum(s2)}/${texNum(s1)})}{\\ln(${texNum(e2)}/${texNum(e1)})} = ${texNum(n)}, \\qquad K = \\frac{\\sigma_1}{\\varepsilon_1^n} = ${texQ(K, 'MPa')}`,
  });
  steps.push({
    title: '3. Necking strain & UTS predicted by the fit',
    tex: `\\varepsilon_{\\text{neck}} = n = ${texNum(n)}, \\qquad l_{\\text{neck}} = l_0 e^n = ${texQ(p.l0 * Math.exp(n), 'mm')}, \\qquad \\text{UTS} = K n^n e^{-n} = ${texQ(UTS, 'MPa')}, \\qquad P_{\\max} = ${texScaled(scaleForce(UTS * A0))}`,
  });
  if (e2 > n) warnings.push({ level: 'warn', message: `Reading 2 (ε = ${fmt(e2, 3)}) lies beyond the predicted necking strain n = ${fmt(n, 3)}: it may not be in the uniform range.` });
  return done([
    { key: 'n', label: 'Strain-hardening exponent', symbol: 'n', value: n, primary: true },
    { key: 'K', label: 'Strength coefficient', symbol: 'K', value: K, unit: 'MPa', primary: true },
    { key: 's1', label: 'True stress, reading 1', symbol: '\\sigma_1', value: s1, unit: 'MPa' },
    { key: 's2', label: 'True stress, reading 2', symbol: '\\sigma_2', value: s2, unit: 'MPa' },
    { key: 'UTS', label: 'Predicted UTS', symbol: '\\text{UTS}', value: UTS, unit: 'MPa', primary: true },
    { key: 'Pmax', label: 'Predicted maximum load', symbol: 'P_{\\max}', value: scaleForce(UTS * A0).value, unit: scaleForce(UTS * A0).unit },
  ]);
}

function computeRaw(v: Values, p: TensileParams, steps: Step[], warnings: Warning[], done: Done, fail: (m: string) => ComputeResult) {
  const Pel = num(v, 'Pel') * 1000;
  const dlel = num(v, 'dlel');
  const Py = num(v, 'Py') * 1000;
  const Pmax = num(v, 'Pmax') * 1000;
  const lu = num(v, 'lu');
  const Pf = num(v, 'Pf') * 1000;
  if (!(lu > p.l0 && p.lf >= lu)) return fail('Gage lengths must satisfy l₀ < l_u ≤ l_f.');
  if (!(p.df < p.d0)) return fail('The neck diameter d_f must be smaller than d₀.');
  if (!(Pmax >= Py)) return fail('The maximum load cannot be lower than the 0.2 % offset load.');
  const A0 = (Math.PI * p.d0 * p.d0) / 4;
  const E = (Pel / A0 / (dlel / p.l0)) / 1000;
  const Y = Py / A0;
  const UTS = Pmax / A0;
  const Af = (Math.PI * p.df * p.df) / 4;
  const EL = ((p.lf - p.l0) / p.l0) * 100;
  const RA = ((A0 - Af) / A0) * 100;
  const eu = Math.log(lu / p.l0);
  const Au = (A0 * p.l0) / lu;
  const su = Pmax / Au;
  const n = eu;
  const K = su / Math.pow(eu, n);
  const ef = Math.log(A0 / Af);
  const sf = Pf / Af;
  const sfCurve = K * Math.pow(ef, n);
  const dl = (su / (E * 1000)) * lu;
  steps.push({
    title: '1. Elastic modulus, yield strength & UTS',
    tex:
      `A_0 = ${texQ(A0, 'mm^2')}, \\qquad E = \\frac{P_{\\text{el}}/A_0}{\\Delta l_{\\text{el}}/l_0} = \\frac{${texNum(Pel / A0)}}{${texNum(dlel / p.l0)}} = ${texQ(E, 'GPa')}\\\\` +
      `Y = \\frac{P_y}{A_0} = ${texQ(Y, 'MPa')}, \\qquad \\text{UTS} = \\frac{P_{\\max}}{A_0} = ${texQ(UTS, 'MPa')}`,
  });
  steps.push({
    title: '2. Elongation & reduction of area',
    tex: `\\%\\text{EL} = \\frac{l_f - l_0}{l_0}\\times 100 = ${texQ(EL, '\\%')}, \\qquad \\%\\text{RA} = \\frac{A_0 - A_f}{A_0}\\times 100 = ${texQ(RA, '\\%')}`,
  });
  steps.push({
    title: '3. True values at maximum load → n and K',
    tex:
      `\\varepsilon_u = \\ln\\frac{l_u}{l_0} = ${texNum(eu)}, \\qquad A_u = A_0\\frac{l_0}{l_u} = ${texQ(Au, 'mm^2')}, \\qquad \\sigma_u = \\frac{P_{\\max}}{A_u} = ${texQ(su, 'MPa')}\\\\` +
      `n = \\varepsilon_u = ${texNum(n)}, \\qquad K = \\frac{\\sigma_u}{\\varepsilon_u^n} = ${texQ(K, 'MPa')} \\qquad (\\text{check: } K n^n e^{-n} = ${texQ(K * Math.pow(n, n) * Math.exp(-n), 'MPa')})`,
  });
  steps.push({
    title: '4. Fracture (from the areas)',
    tex:
      `\\varepsilon_f = \\ln\\frac{A_0}{A_f} = ${texNum(ef)}, \\qquad \\sigma_f = \\frac{P_f}{A_f} = ${texQ(sf, 'MPa')}, \\qquad K\\varepsilon_f^n = ${texQ(sfCurve, 'MPa')}\\\\` +
      `\\text{engineering breaking stress } P_f/A_0 = ${texQ(Pf / A0, 'MPa')}`,
    note: 'The measured σ_f is usually above the extrapolated flow curve: the neck carries a triaxial stress state.',
  });
  steps.push({
    title: '5. Unloading at maximum load',
    tex: `\\Delta l_{\\text{el}} = \\frac{\\sigma_u}{E}l_u = \\frac{${texNum(su)}}{${texNum(E * 1000)}}\\times ${texNum(lu)} = ${texQ(dl, 'mm')} \\implies l_{\\text{perm}} = ${texQ(lu - dl, 'mm')}`,
  });
  if (Y / UTS > 0.85) warnings.push({ level: 'info', message: `High Y/UTS = ${fmt(Y / UTS, 3)}: typical of a cold-worked metal.` });
  return done([
    { key: 'E', label: 'Elastic modulus', symbol: 'E', value: E, unit: 'GPa', primary: true },
    { key: 'Y', label: 'Yield strength (0.2 %)', symbol: 'Y', value: Y, unit: 'MPa', primary: true },
    { key: 'UTS', label: 'Tensile strength', symbol: '\\text{UTS}', value: UTS, unit: 'MPa', primary: true },
    { key: 'el', label: 'Elongation', symbol: '\\%\\text{EL}', value: EL, unit: '%' },
    { key: 'ra', label: 'Reduction of area', symbol: '\\%\\text{RA}', value: RA, unit: '%' },
    { key: 'n', label: 'Strain-hardening exponent', symbol: 'n', value: n, primary: true },
    { key: 'K', label: 'Strength coefficient', symbol: 'K', value: K, unit: 'MPa', primary: true },
    { key: 'ef', label: 'True strain at fracture', symbol: '\\varepsilon_f', value: ef },
    { key: 'sf', label: 'True stress at fracture', symbol: '\\sigma_f', value: sf, unit: 'MPa' },
    { key: 'lperm', label: 'Permanent length if unloaded at P_max', symbol: 'l_{\\text{perm}}', value: lu - dl, unit: 'mm' },
  ]);
}

function compute(v: Values, m: Material): ComputeResult {
  const p = readTensile(v, m);
  const steps: Step[] = [];
  const warnings: Warning[] = [];
  const fail = (message: string): ComputeResult => ({ ok: false, outputs: [], steps: [], warnings: [{ level: 'error', message }] });
  const done: Done = (outputs) => ({ ok: true, outputs, steps, warnings });
  const t = p.testType ?? 'tensile';

  if (t === 'tensile') return computeTensile(p, steps, warnings, done, fail);
  if (t === 'point') return computeReading(v, p, m, steps, warnings, done, fail);
  if (t === 'fit2') return computeFit2(v, p, steps, warnings, done, fail);
  if (t === 'raw') return computeRaw(v, p, steps, warnings, done, fail);

  if (t === 'fit_ls') {
    const pts = fitPoints(v);
    const xs = pts.map(([e]) => Math.log(e));
    const ys = pts.map(([, s]) => Math.log(s));
    const N = pts.length;
    const sumX = xs.reduce((a, b) => a + b, 0);
    const sumY = ys.reduce((a, b) => a + b, 0);
    const sumXX = xs.reduce((a, b) => a + b * b, 0);
    const sumXY = xs.reduce((a, x, i) => a + x * ys[i], 0);
    const denom = N * sumXX - sumX * sumX;
    if (!(Math.abs(denom) > 1e-12)) return fail('Provide at least two distinct true-strain values.');
    const nFit = (N * sumXY - sumX * sumY) / denom;
    const bFit = (sumY - nFit * sumX) / N;
    const KFit = Math.exp(bFit);
    const meanY = sumY / N;
    const ssTot = ys.reduce((a, y) => a + (y - meanY) ** 2, 0);
    const ssRes = ys.reduce((a, y, i) => a + (y - (bFit + nFit * xs[i])) ** 2, 0);
    const r2 = ssTot > 0 ? 1 - ssRes / ssTot : 1;
    const UTS = KFit * Math.pow(nFit, nFit) * Math.exp(-nFit);
    const sigU = KFit * Math.pow(nFit, nFit);
    if (N === 2) {
      const [[e1, s1], [e2, s2]] = pts;
      steps.push({
        title: '1. Exponent n and strength coefficient K from the two points',
        tex:
          `\\frac{\\sigma_2}{\\sigma_1} = \\left(\\frac{\\varepsilon_2}{\\varepsilon_1}\\right)^n \\implies n = \\frac{\\ln(\\sigma_2/\\sigma_1)}{\\ln(\\varepsilon_2/\\varepsilon_1)} = \\frac{\\ln(${texNum(s2)}/${texNum(s1)})}{\\ln(${texNum(e2)}/${texNum(e1)})} = ${texNum(nFit)}\\\\` +
          `K = \\frac{\\sigma_1}{\\varepsilon_1^n} = \\frac{${texNum(s1)}}{${texNum(e1)}^{${texNum(nFit)}}} = ${texQ(KFit, 'MPa')}`,
      });
    } else steps.push({
      title: '1. Linearize the Hollomon flow curve σ = Kεⁿ',
      tex:
        `x_i = \\ln \\varepsilon_i, \\quad y_i = \\ln \\sigma_i = \\ln K + n\\,x_i \\qquad (N = ${N})\\\\` +
        `\\sum x_i = ${texNum(sumX)}, \\quad \\sum y_i = ${texNum(sumY)}, \\quad \\sum x_i^2 = ${texNum(sumXX)}, \\quad \\sum x_i y_i = ${texNum(sumXY)}`,
    });
    if (N > 2) steps.push({
      title: '2. Least-squares regression for n and K',
      tex:
        `n = \\frac{N\\sum x_i y_i - (\\sum x_i)(\\sum y_i)}{N\\sum x_i^2 - (\\sum x_i)^2} = ${texNum(nFit)}, \\qquad b = \\frac{\\sum y_i - n\\sum x_i}{N} = ${texNum(bFit)}\\\\` +
        `K = e^b = ${texQ(KFit, 'MPa')}, \\qquad R^2 = ${texNum(r2)}`,
    });
    const rises = nFit > 0;
    if (rises) steps.push({
      title: `${N > 2 ? 3 : 2}. True stress at necking and UTS`,
      tex: `\\varepsilon_{\\text{neck}} = n: \\; \\sigma = K n^n = ${texQ(sigU, 'MPa')}, \\qquad \\text{UTS} = K n^n e^{-n} = ${texQ(UTS, 'MPa')}`,
      note: 'UTS is an engineering stress (maximum load / A₀); Knⁿ is the true stress at the same moment.',
    });
    if (!rises) warnings.push({ level: 'warn', message: 'The stress does not rise with the strain (n ≤ 0): check the points. Without strain hardening there is no UTS to predict.' });
    return done([
      { key: 'n', label: 'Strain-hardening exponent', symbol: 'n', value: nFit, primary: true },
      { key: 'K', label: 'Strength coefficient', symbol: 'K', value: KFit, unit: 'MPa', primary: true },
      ...(rises
        ? [
            { key: 'UTS', label: 'Predicted UTS (Knⁿe⁻ⁿ)', symbol: '\\text{UTS}', value: UTS, unit: 'MPa', primary: true },
            { key: 'sigU', label: 'True stress at necking (Knⁿ)', symbol: '\\sigma_{\\text{true,UTS}}', value: sigU, unit: 'MPa' },
          ]
        : []),
      ...(N > 2 ? [{ key: 'R2', label: 'Log-log fit R²', symbol: 'R^2', value: r2 }] : []),
    ]);
  }

  if (t === 'vickers_rockwell') {
    const P = num(v, 'Pv');
    const d = num(v, 'd1v');
    const hrc = num(v, 'HRCin');
    const HV = (1.854368 * P) / (d * d);
    const depthV = d / (2 * Math.SQRT2 * Math.tan((68 * Math.PI) / 180));
    const utsEst = 3.3 * HV;
    const hrcDepth = (100 - hrc) * 0.002;
    steps.push({
      title: '1. Vickers diamond pyramid hardness (136° indenter)',
      tex:
        `\\text{HV} = \\frac{2 P \\sin(136^\\circ/2)}{d^2} = \\frac{1.8544\\times ${texNum(P)}}{${texNum(d)}^2} = ${texNum(HV)}\\;\\text{kgf/mm}^2\\\\` +
        `h_{\\text{V}} = \\frac{d}{2\\sqrt{2}\\tan 68^\\circ} = ${texQ(depthV * 1000, '\\mu m')}, \\qquad \\text{UTS} \\approx 3.3\\,\\text{HV} = ${texQ(utsEst, 'MPa')}`,
    });
    steps.push({
      title: '2. Rockwell C differential depth (10 kgf minor → 150 kgf major)',
      tex: `\\text{HRC} = 100 - \\frac{\\Delta h}{0.002\\,\\text{mm}} \\implies \\Delta h = (100 - ${texNum(hrc)})\\times 0.002 = ${texQ(hrcDepth, 'mm')}`,
      note: 'Vickers uses one load-independent geometry across soft and hard metals; Rockwell reads depth directly without optical diagonal measurement.',
    });
    return done([
      { key: 'HV', label: 'Vickers hardness', symbol: '\\text{HV}', value: HV, primary: true },
      { key: 'hV', label: 'Vickers indent depth', symbol: 'h_{\\text{V}}', value: depthV * 1000, unit: 'μm', primary: true },
      { key: 'UTS', label: 'Estimated steel UTS', symbol: '\\text{UTS}', value: utsEst, unit: 'MPa', primary: true },
      { key: 'dhHRC', label: `Rockwell C depth (${hrc} HRC)`, symbol: '\\Delta h_{\\text{HRC}}', value: hrcDepth, unit: 'mm' },
    ]);
  }

  if (t === 'fatigue') {
    const N1 = num(v, 'N1f');
    const S1 = num(v, 'S1f');
    const N2 = num(v, 'N2f');
    const S2 = num(v, 'S2f');
    const Se = num(v, 'Sef');
    const Sq = num(v, 'Sqf');
    const Nq = num(v, 'Nqf');
    if (!(N2 > N1 && S1 > S2)) return fail('Set N₂ > N₁ and σ₁ > σ₂ on the downward S–N slope.');
    if (!(Se < S1)) return fail('The endurance limit σ_e must lie below σ₁.');
    const x1 = Math.log10(N1);
    const x2 = Math.log10(N2);
    const bSlope = (S2 - S1) / (x2 - x1);
    const aInt = S1 - bSlope * x1;
    const xKnee = (Se - aInt) / bSlope;
    const Ne = Math.pow(10, xKnee);
    const finiteLife = Sq > Se;
    const xFail = (Sq - aInt) / bSlope;
    const atOnce = finiteLife && xFail <= 0;
    const Nf = finiteLife ? Math.pow(10, Math.max(0, xFail)) : Infinity;
    const Sallow = Math.max(Se, aInt + bSlope * Math.log10(Nq));
    steps.push({
      title: '1. S–N line (σ against log₁₀ N) & endurance knee',
      tex:
        `b = \\frac{\\sigma_2 - \\sigma_1}{\\log_{10}(N_2/N_1)} = \\frac{${texNum(S2)} - ${texNum(S1)}}{\\log_{10}(${texNum(N2 / N1)})} = ${texQ(bSlope, 'MPa/decade')}\\\\` +
        `\\sigma_e = ${texQ(Se, 'MPa')} \\implies \\log_{10} N_e = ${texNum(xKnee)} \\implies N_e = ${texNum(Ne)}\\;\\text{cycles}`,
    });
    steps.push({
      title: '2. Lifetime at σ_q and allowable stress at N_q',
      tex:
        (finiteLife
          ? `\\sigma_q = ${texQ(Sq, 'MPa')} > \\sigma_e \\implies \\log_{10} N_f = ${texNum(xFail)} \\implies N_f = ${texNum(Nf)}\\;\\text{cycles}\\\\`
          : `\\sigma_q = ${texQ(Sq, 'MPa')} \\le \\sigma_e = ${texQ(Se, 'MPa')} \\implies \\text{infinite life} \\;(N_f \\to \\infty)\\\\`) +
        `\\sigma_{\\text{allow}}(N_q = ${texNum(Nq)}) = ${texQ(Sallow, 'MPa')}`,
    });
    if (atOnce) warnings.push({ level: 'warn', message: `At σ_q = ${fmt(Sq, 3)} MPa the S–N line ends before the first cycle: the part breaks when it is loaded for the first time.` });
    if (!finiteLife) warnings.push({ level: 'info', message: `Applied stress ${fmt(Sq, 3)} MPa ≤ endurance limit ${fmt(Se, 3)} MPa: no fatigue failure expected (infinite life).` });
    return done([
      { key: 'Nf', label: finiteLife ? 'Predicted fatigue life' : 'Life (> endurance knee)', symbol: 'N_f', value: finiteLife ? Nf : Ne, unit: 'cycles', primary: true },
      { key: 'logNf', label: finiteLife ? 'log₁₀(N_f)' : 'Endurance knee log₁₀(N_e)', symbol: '\\log_{10} N', value: finiteLife ? Math.max(0, xFail) : xKnee, primary: true },
      { key: 'Sallow', label: `Allowable stress at N_q`, symbol: '\\sigma_{\\text{allow}}', value: Sallow, unit: 'MPa', primary: true },
      { key: 'Ne', label: 'Endurance knee cycles', symbol: 'N_e', value: Ne, unit: 'cycles' },
    ]);
  }

  if (t === 'creep') {
    const Tc = num(v, 'Tc');
    const sc = num(v, 'sigmaC');
    const e0 = num(v, 'eps0c');
    const e1 = num(v, 'eps1c');
    const tau = num(v, 'tau1c');
    const edot = num(v, 'epsDotMin');
    const tr = num(v, 'tRupt');
    const epsAt = (time: number) => e0 + e1 * (1 - Math.exp(-time / tau)) + edot * time + 0.02 * Math.pow(time / tr, 6);
    const eRupt = epsAt(tr);
    const t2Onset = Math.min(3 * tau, 0.7 * tr);
    const t3Onset = 0.78 * tr;
    const homol = (Tc + 273.15) / (m.Tm + 273.15);
    if (!(homol < 1)) return fail('The test temperature must be below the melting temperature of the material.');
    steps.push({
      title: '1. Homologous temperature & three creep stages',
      tex:
        `\\frac{T}{T_m} = \\frac{${texNum(Tc + 273.15)}}{${texNum(m.Tm + 273.15)}} = ${texNum(homol)}, \\qquad \\sigma_c = ${texQ(sc, 'MPa')}\\\\` +
        `\\varepsilon(t) = \\varepsilon_0 + \\varepsilon_{\\text{tr}}(1 - e^{-t/\\tau_1}) + \\dot{\\varepsilon}_s t + \\varepsilon_{\\text{tert}}(t)`,
    });
    steps.push({
      title: '2. Stage transitions & total creep rupture strain',
      tex:
        `t_{\\text{II,onset}} \\approx ${texQ(t2Onset, 'h')}, \\qquad t_{\\text{III,onset}} \\approx ${texQ(t3Onset, 'h')}\\\\` +
        `\\varepsilon_r = \\varepsilon(t_r = ${texQ(tr, 'h')}) = ${texNum(e0)} + ${texNum(e1 * (1 - Math.exp(-tr / tau)))} + ${texNum(edot)}\\times ${texNum(tr)} + 0.02 = ${texNum(eRupt)}\\;(${texQ(eRupt * 100, '\\%')})`,
      note: 'The last stage is only sketched: it adds 2 % of strain up to rupture.',
    });
    if (homol < 0.4) warnings.push({ level: 'info', message: `T/T_m = ${fmt(homol, 2)} < 0.4 for ${m.name}: thermally activated diffusion creep is usually minor below 0.4 T_m.` });
    return done([
      { key: 'eRupt', label: 'Creep rupture strain', symbol: '\\varepsilon_r', value: eRupt, primary: true },
      { key: 'edot', label: 'Steady-state rate', symbol: '\\dot{\\varepsilon}_s', value: edot, unit: '1/h', primary: true },
      { key: 'homol', label: 'Homologous ratio T/T_m', symbol: 'T/T_m', value: homol, primary: true },
      { key: 't3', label: 'Tertiary creep onset', symbol: 't_{\\text{III}}', value: t3Onset, unit: 'h' },
    ]);
  }

  if (t === 'compression') {
    const h0 = num(v, 'hc0');
    const hf = num(v, 'hcf');
    const mu = num(v, 'muC') || 0;
    if (!(hf < h0)) return fail('The final height must be smaller than the initial height.');
    const A0 = (Math.PI * p.d0 * p.d0) / 4;
    const e = (hf - h0) / h0;
    const eps = Math.log(h0 / hf);
    const Af = (A0 * h0) / hf;
    const df = Math.sqrt((4 * Af) / Math.PI);
    const Yf = p.K * Math.pow(eps, p.n);
    const F0 = Yf * Af;
    const fric = 1 + (2 * mu * (df / 2)) / (3 * hf);
    const F = F0 * fric;
    const u = (p.K * Math.pow(eps, p.n + 1)) / (p.n + 1);
    const V = A0 * h0;
    const W = (u * V) / 1000;
    steps.push({
      title: '1. Engineering & true strain',
      tex: `e = \\frac{h_f - h_0}{h_0} = \\frac{${texNum(hf)} - ${texNum(h0)}}{${texNum(h0)}} = ${texNum(e)}, \\qquad \\varepsilon = \\ln\\frac{h_0}{h_f} = ${texNum(eps)} \\;(\\text{compressive})`,
    });
    steps.push({
      title: '2. Final diameter (volume constancy)',
      tex: `A_f = A_0\\frac{h_0}{h_f} = ${texNum(A0)}\\times ${texNum(h0 / hf)} = ${texQ(Af, 'mm^2')}, \\qquad d_f = ${texQ(df, 'mm')}`,
    });
    steps.push({
      title: '3. Force at the end of the stroke',
      tex:
        `Y_f = K\\varepsilon^n = ${texNum(p.K)}\\times ${texNum(eps)}^{${texNum(p.n)}} = ${texQ(Yf, 'MPa')}, \\qquad F = Y_f A_f = ${texScaled(scaleForce(F0))}` +
        (mu > 0 ? `\\\\F_\\mu = Y_f A_f\\left(1 + \\frac{2\\mu r}{3h}\\right) = ${texScaled(scaleForce(F0))}\\times ${texNum(fric)} = ${texScaled(scaleForce(F))}` : ''),
      note: mu > 0 ? 'With friction the specimen barrels and the measured force overestimates the flow stress.' : 'Frictionless: the pressure equals the flow stress and the force uses the current area.',
    });
    steps.push({
      title: '4. Work done on the specimen',
      tex: `u = \\frac{K\\varepsilon^{n+1}}{n+1} = ${texQ(u, 'MJ/m^3')}, \\qquad W = uV = ${texQ(u, 'MJ/m^3')}\\times ${texQ(V, 'mm^3')} = ${texScaled(scaleEnergy(W))}`,
      note: 'Frictionless work (1 N/mm² × 1 mm³ = 1 N·mm = 10⁻³ J).',
    });
    if (h0 / p.d0 > 2) warnings.push({ level: 'warn', message: `h₀/d₀ = ${fmt(h0 / p.d0, 3)} > 2: a slender specimen may buckle during the test.` });
    return done([
      { key: 'e', label: 'Engineering strain', symbol: 'e', value: e },
      { key: 'eps', label: 'True strain', symbol: '\\varepsilon', value: eps, primary: true },
      { key: 'df', label: 'Final diameter', symbol: 'd_f', value: df, unit: 'mm' },
      { key: 'Yf', label: 'Flow stress', symbol: 'Y_f', value: Yf, unit: 'MPa', primary: true },
      { key: 'F', label: mu > 0 ? 'Force (with friction)' : 'Force (frictionless)', symbol: 'F', value: scaleForce(F).value, unit: scaleForce(F).unit, primary: true },
      { key: 'u', label: 'Specific energy', symbol: 'u', value: u, unit: 'MJ/m³' },
      { key: 'W', label: 'Work', symbol: 'W', value: scaleEnergy(W).value, unit: scaleEnergy(W).unit, primary: true },
    ]);
  }

  if (t === 'torsion') {
    const r = num(v, 'rT');
    const th = num(v, 'tT');
    const l = num(v, 'lT');
    const T = num(v, 'Tq') * 1000;
    const phi = (num(v, 'phiT') * Math.PI) / 180;
    const turns = num(v, 'turnsF') || 0;
    const tau = T / (2 * Math.PI * r * r * th);
    const gamma = (r * phi) / l;
    const G = tau / gamma / 1000;
    const nu = p.E / (2 * G) - 1;
    steps.push({
      title: '1. Shear stress, shear strain & shear modulus',
      tex:
        `\\tau = \\frac{T}{2\\pi r^2 t} = \\frac{${texNum(T)}}{2\\pi\\times ${texNum(r)}^2\\times ${texNum(th)}} = ${texQ(tau, 'MPa')}, \\qquad \\phi = ${texQ(phi, 'rad')}\\\\` +
        `\\gamma = \\frac{r\\phi}{l} = \\frac{${texNum(r)}\\times ${texNum(phi)}}{${texNum(l)}} = ${texNum(gamma)}, \\qquad G = \\frac{\\tau}{\\gamma} = ${texQ(G, 'GPa')}`,
      note: 'T in N·mm, φ in radians.',
    });
    steps.push({
      title: '2. Poisson ratio from E and G',
      tex: `G = \\frac{E}{2(1 + \\nu)} \\implies \\nu = \\frac{E}{2G} - 1 = \\frac{${texNum(p.E)}}{2\\times ${texNum(G)}} - 1 = ${texNum(nu)}`,
      note: 'E from the material properties.',
    });
    const outputs: OutputValue[] = [
      { key: 'tau', label: 'Shear stress', symbol: '\\tau', value: tau, unit: 'MPa', primary: true },
      { key: 'gamma', label: 'Shear strain', symbol: '\\gamma', value: gamma, primary: true },
      { key: 'G', label: 'Shear modulus', symbol: 'G', value: G, unit: 'GPa', primary: true },
      { key: 'nu', label: "Poisson's ratio", symbol: '\\nu', value: nu },
    ];
    if (turns > 0) {
      const gf = (r * turns * 2 * Math.PI) / l;
      steps.push({ title: '3. Shear strain at fracture', tex: `\\phi_f = ${texNum(turns)}\\times 2\\pi = ${texQ(turns * 2 * Math.PI, 'rad')}, \\qquad \\gamma_f = \\frac{r\\phi_f}{l} = ${texNum(gf)}` });
      outputs.push({ key: 'gf', label: 'Shear strain at fracture', symbol: '\\gamma_f', value: gf });
    }
    if (nu < 0 || nu > 0.5) warnings.push({ level: 'warn', message: `ν = ${fmt(nu, 3)} is outside 0–0.5: check E, the torque and the twist angle.` });
    return done(outputs);
  }

  if (t === 'hardness') {
    const D = num(v, 'Dball');
    const P = num(v, 'Pkg');
    const d = num(v, 'dInd');
    const HBt = num(v, 'HBtarget');
    const Ym = num(v, 'Ymeas') || 0;
    if (!(d < D)) return fail('The indentation diameter must be smaller than the ball diameter.');
    const HB = (2 * P) / (Math.PI * D * (D - Math.sqrt(D * D - d * d)));
    const UTS = 3.5 * HB;
    const H = HB * 9.81;
    const Yann = H / 5;
    const Ycw = H / 3;
    const k = (2 * P) / (HBt * Math.PI * D);
    const dT = k < D ? Math.sqrt(D * D - Math.pow(D - k, 2)) : NaN;
    steps.push({
      title: '1. Brinell hardness',
      tex: `\\text{HB} = \\frac{2P}{\\pi D\\left(D - \\sqrt{D^2 - d^2}\\right)} = \\frac{2\\times ${texNum(P)}}{\\pi\\times ${texNum(D)}\\left(${texNum(D)} - \\sqrt{${texNum(D)}^2 - ${texNum(d)}^2}\\right)} = ${texNum(HB)}\\;\\text{kg/mm}^2`,
    });
    steps.push({
      title: '2. Hardness–strength relations',
      tex:
        `\\text{UTS} \\approx 3.5\\,\\text{HB} = ${texQ(UTS, 'MPa')} \\;(\\text{steels}), \\qquad H = ${texNum(HB)}\\times 9.81 = ${texQ(H, 'MPa')}\\\\` +
        `Y_{\\text{annealed}} \\approx \\frac{H}{5} = ${texQ(Yann, 'MPa')}, \\qquad Y_{\\text{cold worked}} \\approx \\frac{H}{3} = ${texQ(Ycw, 'MPa')}`,
      note: 'H and Y need the same units: convert HB (kg/mm²) to MPa first (×9.81).',
    });
    steps.push({
      title: `3. Indentation diameter for HB = ${fmt(HBt, 4)}`,
      tex: `D - \\sqrt{D^2 - d^2} = \\frac{2P}{\\pi D\\,\\text{HB}} = ${texNum(k)} \\implies d = \\sqrt{D^2 - (D - ${texNum(k)})^2} = ${Number.isFinite(dT) ? texQ(dT, 'mm') : '\\text{(not possible with this load)}'}`,
    });
    const outputs: OutputValue[] = [
      { key: 'HB', label: 'Brinell hardness', symbol: '\\text{HB}', value: HB, primary: true },
      { key: 'UTS', label: 'Estimated UTS (steel)', symbol: '\\text{UTS}', value: UTS, unit: 'MPa', primary: true },
      { key: 'Yann', label: 'Yield estimate if annealed', symbol: 'Y_{\\text{ann}}', value: Yann, unit: 'MPa' },
      { key: 'Ycw', label: 'Yield estimate if cold worked', symbol: 'Y_{\\text{cw}}', value: Ycw, unit: 'MPa' },
      ...(Number.isFinite(dT) ? [{ key: 'dT', label: `Indentation for HB = ${fmt(HBt, 4)}`, symbol: 'd^*', value: dT, unit: 'mm' }] : []),
    ];
    if (!Number.isFinite(dT)) warnings.push({ level: 'warn', message: `A metal with HB = ${fmt(HBt, 4)} is too soft for this load: the ball would sink in completely. Take a smaller load.` });
    if (Ym > 0) {
      const state = Math.abs(Ym - Ycw) < Math.abs(Ym - Yann) ? 'cold worked' : 'annealed';
      outputs.push({ key: 'ratio', label: 'Y_test / UTS', symbol: 'Y/\\text{UTS}', value: Ym / UTS });
      warnings.push({
        level: 'info',
        message: `Measured Y = ${fmt(Ym, 4)} MPa is closest to the ${state} estimate (${fmt(state === 'annealed' ? Yann : Ycw, 4)} MPa); Y/UTS = ${fmt(Ym / UTS, 3)} (${Ym / UTS > 0.8 ? 'high → cold worked' : 'moderate → annealed'}).`,
      });
    }
    if (d < 0.24 * D || d > 0.6 * D) warnings.push({ level: 'info', message: 'Brinell tests are valid for d ≈ 0.24D–0.6D; choose a different load otherwise.' });
    return done(outputs);
  }

  // Strain-rate sensitivity
  const r1 = num(v, 'r1');
  const s1 = num(v, 's1');
  const r2 = num(v, 'r2');
  const s2 = num(v, 's2');
  const r3 = num(v, 'r3');
  if (!(r1 !== r2)) return fail('The two strain rates must be different.');
  const mm = Math.log(s2 / s1) / Math.log(r2 / r1);
  const C = s1 / Math.pow(r1, mm);
  const s3 = C * Math.pow(r3, mm);
  steps.push({
    title: '1. Strain-rate sensitivity exponent & strength constant',
    tex: `\\frac{\\sigma_2}{\\sigma_1} = \\left(\\frac{\\dot{\\varepsilon}_2}{\\dot{\\varepsilon}_1}\\right)^m \\implies m = \\frac{\\ln(${texNum(s2)}/${texNum(s1)})}{\\ln(${texNum(r2)}/${texNum(r1)})} = ${texNum(mm)}, \\qquad C = \\frac{\\sigma_1}{\\dot{\\varepsilon}_1^m} = ${texQ(C, 'MPa')}`,
  });
  steps.push({
    title: '2. Prediction at another strain rate',
    tex: `\\sigma_3 = C\\dot{\\varepsilon}_3^m = ${texNum(C)}\\times ${texNum(r3)}^{${texNum(mm)}} = ${texQ(s3, 'MPa')}, \\qquad \\frac{\\sigma_3}{\\sigma_1} = ${texNum(s3 / s1)}`,
    note: 'Forging forces scale with the flow stress, so a fast hammer needs a larger force than a slow press for the same hot part.',
  });
  if (mm > 0.3) warnings.push({ level: 'info', message: `m = ${fmt(mm, 3)} is high: superplastic behaviour (large uniform elongation, delayed necking).` });
  return done([
    { key: 'm', label: 'Strain-rate sensitivity', symbol: 'm', value: mm, primary: true },
    { key: 'C', label: 'Strength constant', symbol: 'C', value: C, unit: 'MPa', primary: true },
    { key: 's3', label: `Flow stress at ε̇ = ${fmt(r3, 4)} 1/s`, symbol: '\\sigma_3', value: s3, unit: 'MPa', primary: true },
  ]);
}

function charts(v: Values, m: Material): ChartSpec[] {
  const res = compute(v, m);
  if (!res.ok) return [];
  const p = readTensile(v, m);
  const t = p.testType ?? 'tensile';
  const out = (k: string) => res.outputs.find((o) => o.key === k)?.value ?? NaN;

  if (t === 'tensile') {
    const lMax = Math.max(p.lf, p.l0 * Math.exp(p.n * 1.6));
    const ls = linspace(p.l0 * 1.0005, lMax, 90);
    const s = solveTensile(p);
    return [
      {
        id: 'tensile-stress-strain',
        title: 'True Flow Curve vs. Engineering Stress–Strain',
        xLabel: 'Strain (true ε or engineering e)',
        yLabel: 'Stress (MPa)',
        series: [{ label: 'True σ = Kεⁿ (elastic start)', points: ls.map((l) => { const q = solveTensile(p, l); return [q.eps, q.sigmaTrue]; }) }],
        cursor: (prog) => tensionFrame(p.l0, p.d0, p.lf, p.df, p.n, prog, true).eps,
        marker: [s.epsNeck, s.sigmaTrueUTS],
      },
      {
        id: 'tensile-engineering',
        title: 'Engineering Stress–Strain (schematic after necking)',
        xLabel: 'Engineering strain e',
        yLabel: 'Engineering stress (MPa)',
        series: [{ label: 'σ_eng(e)', points: ls.map((l) => { const q = solveTensile(p, l); return [q.e, q.sigmaEng]; }) }],
        cursor: (prog) => tensionFrame(p.l0, p.d0, p.lf, p.df, p.n, prog, true).e,
      },
    ];
  }
  if (t === 'point') {
    const q = readReading(v, p, m.UTS);
    if (q.lKnown) {
      const ls = linspace(p.l0, q.l * 1.25, 60);
      return [
        {
          id: 'reading-strains',
          title: 'Engineering and True Strain vs. Length',
          xLabel: 'Length l (mm)',
          yLabel: 'Strain',
          series: [
            { label: 'e = (l − l₀)/l₀', points: ls.map((l) => [l, l / p.l0 - 1]) },
            { label: 'ε = ln(l/l₀)', points: ls.map((l) => [l, Math.log(l / p.l0)]), dashed: true },
          ],
          markers: [[q.l, Math.log(q.l / p.l0)]],
          marker: [q.l, q.e],
        },
      ];
    }
    const Pk = num(v, 'Pr');
    const top = Math.max(Pk, (m.UTS * q.A0) / 1000) * 1.1;
    return [
      {
        id: 'reading-stress',
        title: 'Engineering Stress vs. Load',
        xLabel: 'Load P (kN)',
        yLabel: 'S = P/A₀ (MPa)',
        series: [
          { label: 'S = P/A₀', points: [[0, 0], [top, (top * 1000) / q.A0]] },
          { label: 'Yield strength Y', points: [[0, p.Y], [top, p.Y]], dashed: true },
          { label: 'UTS', points: [[0, m.UTS], [top, m.UTS]], dashed: true },
        ],
        marker: [Pk, q.S],
      },
    ];
  }
  if (t === 'fit2' || t === 'raw' || t === 'fit_ls') {
    const K = out('K');
    const n = out('n');
    const eMax = t === 'fit_ls' ? Math.max(Math.max(...fitPoints(v).map((q) => q[0])) * 1.4, n * 1.8, 0.2) : Math.max(n * 2.5, 0.3);
    const es = linspace(0.001, eMax, 80);
    const pts: [number, number][] =
      t === 'fit2'
        ? [
            [Math.log(num(v, 'l1') / p.l0), out('s1')],
            [Math.log(num(v, 'l2') / p.l0), out('s2')],
          ]
        : t === 'fit_ls'
          ? fitPoints(v)
          : [
              [n, K * Math.pow(n, n)],
              [out('ef'), out('sf')],
            ];
    return [
      {
        id: 'tensile-fit',
        title:
          t === 'fit2'
            ? 'Fitted Flow Curve σ = Kεⁿ Through the Two Readings'
            : t === 'fit_ls'
              ? 'Least-Squares Power-Law Fit σ = Kεⁿ'
              : 'Flow Curve from the Test Record (max load & fracture points)',
        xLabel: 'True strain ε',
        yLabel: 'True stress σ (MPa)',
        series: [{ label: `σ = ${fmt(K, 4)} ε^${fmt(n, 3)}`, points: es.map((e) => [e, K * Math.pow(e, n)]) }],
        markers: pts,
        marker: n > 0 ? [n, K * Math.pow(n, n)] : undefined,
      },
    ];
  }
  if (t === 'vickers_rockwell') {
    const P = num(v, 'Pv');
    const ds = linspace(0.15, 1.0, 65);
    return [
      {
        id: 'vickers-curve',
        title: `Vickers Hardness HV vs. Diagonal d (P = ${P} kgf)`,
        xLabel: 'Indentation diagonal d (mm)',
        yLabel: 'HV (kgf/mm²)',
        series: [{ label: 'HV = 1.854 P / d²', points: ds.map((d) => [d, (1.854368 * P) / (d * d)]) }],
        marker: [num(v, 'd1v'), out('HV')],
      },
    ];
  }
  if (t === 'fatigue') {
    const N1 = num(v, 'N1f');
    const S1 = num(v, 'S1f');
    const N2 = num(v, 'N2f');
    const S2 = num(v, 'S2f');
    const Se = num(v, 'Sef');
    const Sq = num(v, 'Sqf');
    const x1 = Math.log10(N1);
    const x2 = Math.log10(N2);
    const bSlope = (S2 - S1) / (x2 - x1);
    const aInt = S1 - bSlope * x1;
    const xs = linspace(x1 - 0.5, Math.max(x2, out('logNf')) + 1.0, 80);
    return [
      {
        id: 'sn-curve',
        title: 'Fatigue S–N Curve (semi-log with endurance limit σ_e)',
        xLabel: 'log₁₀(cycles N)',
        yLabel: 'Stress amplitude σ (MPa)',
        series: [
          { label: 'S–N life curve', points: xs.map((x) => [x, Math.max(Se, aInt + bSlope * x)]) },
          { label: 'Endurance limit σ_e', points: [[xs[0], Se], [xs[xs.length - 1], Se]], dashed: true },
        ],
        markers: [[x1, S1], [x2, S2]],
        marker: [out('logNf'), Math.max(Se, Sq)],
        cursor: (prog) => lerp(xs[0], out('logNf'), prog),
      },
    ];
  }
  if (t === 'creep') {
    const e0 = num(v, 'eps0c');
    const e1 = num(v, 'eps1c');
    const tau = num(v, 'tau1c');
    const edot = num(v, 'epsDotMin');
    const tr = num(v, 'tRupt');
    const ts = linspace(0, tr, 80);
    const epsAt = (time: number) => e0 + e1 * (1 - Math.exp(-time / tau)) + edot * time + 0.02 * Math.pow(time / tr, 6);
    return [
      {
        id: 'creep-curve',
        title: 'Creep Strain vs. Time (Stage I primary → II steady → III rupture)',
        xLabel: 'Time t (h)',
        yLabel: 'Total creep strain ε',
        series: [{ label: 'ε(t)', points: ts.map((ti) => [ti, epsAt(ti)]) }],
        marker: [out('t3'), epsAt(out('t3'))],
        cursor: (prog) => prog * tr,
      },
    ];
  }
  if (t === 'compression') {
    const h0 = num(v, 'hc0');
    const hf = num(v, 'hcf');
    const mu = num(v, 'muC') || 0;
    const A0 = (Math.PI * p.d0 * p.d0) / 4;
    const hs = linspace(h0 * 0.999, hf, 70);
    const F = (h: number, muX: number) => {
      const eps = Math.log(h0 / h);
      const A = (A0 * h0) / h;
      const r = Math.sqrt(A / Math.PI);
      return (p.K * Math.pow(Math.max(eps, 0.002), p.n) * A * (1 + (2 * muX * r) / (3 * h))) / 1000;
    };
    return [
      {
        id: 'compression-force',
        title: 'Compression Force vs. Height Reduction',
        xLabel: 'Height reduction Δh (mm)',
        yLabel: 'Force F (kN)',
        series: [
          { label: mu > 0 ? `With friction (μ = ${mu})` : 'Frictionless', points: hs.map((h) => [h0 - h, F(h, mu)]) },
          ...(mu > 0 ? [{ label: 'Frictionless', points: hs.map((h) => [h0 - h, F(h, 0)] as [number, number]), dashed: true }] : []),
        ],
        cursor: (prog) => h0 - compressionFrame(h0, hf, p.d0, mu, prog).h,
      },
    ];
  }
  if (t === 'torsion') {
    const g = out('gamma');
    const tau = out('tau');
    return [
      {
        id: 'torsion-line',
        title: 'Elastic Shear Stress vs. Shear Strain (slope = G)',
        xLabel: 'Shear strain γ',
        yLabel: 'Shear stress τ (MPa)',
        series: [{ label: `τ = G γ, G = ${fmt(out('G'), 3)} GPa`, points: [[0, 0], [g * 1.5, tau * 1.5]] }],
        marker: [g, tau],
      },
    ];
  }
  if (t === 'hardness') {
    const D = num(v, 'Dball');
    const P = num(v, 'Pkg');
    const ds = linspace(D * 0.15, D * 0.8, 70);
    return [
      {
        id: 'brinell-curve',
        title: `Brinell Hardness vs. Indentation Diameter (D = ${D} mm, P = ${P} kg)`,
        xLabel: 'Indentation diameter d (mm)',
        yLabel: 'HB (kg/mm²)',
        series: [{ label: 'HB(d)', points: ds.map((d) => [d, (2 * P) / (Math.PI * D * (D - Math.sqrt(D * D - d * d)))]) }],
        marker: [num(v, 'dInd'), out('HB')],
      },
    ];
  }
  const C = out('C');
  const mm = out('m');
  const r1 = num(v, 'r1');
  const r2 = num(v, 'r2');
  const r3 = num(v, 'r3');
  const lo = Math.log10(Math.min(r1, r2, r3)) - 0.5;
  const hi = Math.log10(Math.max(r1, r2, r3)) + 0.5;
  const xs = linspace(lo, hi, 60);
  return [
    {
      id: 'rate-loglog',
      title: 'Strain-Rate Sensitivity (log–log: slope = m)',
      xLabel: 'log₁₀ strain rate',
      yLabel: 'log₁₀ flow stress',
      series: [{ label: `σ = ${fmt(C, 4)} ε̇^${fmt(mm, 3)}`, points: xs.map((x) => [x, Math.log10(C) + mm * x]) }],
      markers: [
        [Math.log10(r1), Math.log10(num(v, 's1'))],
        [Math.log10(r2), Math.log10(num(v, 's2'))],
      ],
      marker: [Math.log10(r3), Math.log10(out('s3'))],
    },
  ];
}

interface Built {
  d: TestDrawing;
  /** Strain field available: legend scale and note. */
  field?: { eMax: number; name: string; symbol: string; current: string };
  /** The same state for the 3D view. */
  spec: TestSpec;
}

/** Flow curve of the specimen in the tension drawing (prior cold work shifts it). */
function tensionFlow(p: TensileParams) {
  const pre = p.epsPre ?? 0;
  const Yc = Math.max(p.Y, pre > 0 ? p.K * Math.pow(pre, p.n) : 0);
  const flow = (e: number) => (e <= 0 ? 0 : Math.min(p.E * 1000 * e, Math.max(Yc, p.K * Math.pow(e + pre, p.n))));
  return { pre, Yc, flow };
}

/** Drawing of the selected test from the inputs and the solved outputs. */
function buildDrawing(v: Values, m: Material, out: (k: string) => number, progress: number, strain: boolean): Built {
  const p = readTensile(v, m);
  const t = p.testType ?? 'tensile';
  const base = { strain, eMax: STRAIN_SCALE_MAX, work: 'work' as Fill };
  if (t === 'tensile') {
    const { pre, Yc, flow } = tensionFlow(p);
    const eMax = tensionScale(p);
    const eF = 2 * Math.log(p.d0 / p.df);
    return {
      spec: { kind: 'tension', f: tensionFrame(p.l0, p.d0, p.lf, p.df, Math.max(0, p.n - pre), progress, true), measured: true, loadKnown: true },
      d: tensionDrawing({ l0: p.l0, d0: p.d0, lf: p.lf, df: p.df, eu: Math.max(0, p.n - pre), flow, Y: Yc }, progress, { ...base, eMax }, pre > 0 ? `Tension test after prior cold work ε = ${fmt(pre, 3)}, external view` : 'Tension test, round specimen, external view'),
      field: { eMax, name: 'true strain', symbol: 'ε', current: `True strain at fracture ε_f = 2 ln(d₀/d_f) = ${fmt(eF, 3)}` },
    };
  }
  if (t === 'point') {
    const q = readReading(v, p, m.UTS);
    const eps = Math.log(q.lDraw / p.l0);
    const eMax = strainScale(eps);
    return {
      spec: { kind: 'tension', f: readingFrame({ l0: p.l0, d0: p.d0, l: q.lDraw, lPerm: q.lPerm }, progress).f, measured: q.lKnown || q.S <= q.Y, loadKnown: q.S > 0 },
      d: readingDrawing({ ...q, l0: p.l0, d0: p.d0, l: q.lDraw }, progress, { ...base, eMax }),
      field: { eMax, name: 'true strain', symbol: 'ε', current: q.lKnown ? `True strain at the reading ε = ${fmt(eps, 3)}` : 'Length not given: strain schematic' },
    };
  }
  if (t === 'fit2' || t === 'fit_ls') {
    const pts: Reading[] =
      t === 'fit2'
        ? [
            { e: Math.log(num(v, 'l1') / p.l0), s: out('s1'), name: 'Reading 1' },
            { e: Math.log(num(v, 'l2') / p.l0), s: out('s2'), name: 'Reading 2' },
          ]
        : fitPoints(v).map(([e, s], i) => ({ e, s, name: `Point ${i + 1}` }));
    const q = { l0: p.l0, d0: p.d0, K: out('K'), n: out('n'), pts, R2: t === 'fit_ls' && pts.length > 2 ? out('R2') : undefined };
    const eMax = fitScale(q);
    const lEnd = p.l0 * Math.exp(Math.max(...pts.map((r) => r.e)));
    const spec: TestSpec = { kind: 'tension', f: tensionFrame(p.l0, p.d0, lEnd, p.d0 * Math.sqrt(p.l0 / lEnd), 99, progress, false), measured: true, loadKnown: true };
    return { spec, d: fitDrawing(q, progress, { ...base, eMax }), field: { eMax, name: 'true strain', symbol: 'ε', current: `Uniform strain up to ε = ${fmt(Math.max(...pts.map((r) => r.e)), 3)}` } };
  }
  if (t === 'raw') {
    const eMax = tensionScale(p);
    const kN = (k: string) => num(v, k) * 1000;
    return {
      spec: { kind: 'tension', f: tensionFrame(p.l0, p.d0, p.lf, p.df, Math.log(num(v, 'lu') / p.l0), progress, true), measured: true, loadKnown: true },
      d: rawDrawing({ l0: p.l0, d0: p.d0, lf: p.lf, df: p.df, lu: num(v, 'lu'), Pel: kN('Pel'), dlel: num(v, 'dlel'), Py: kN('Py'), Pmax: kN('Pmax'), Pf: kN('Pf'), E: out('E'), K: out('K'), n: out('n') }, progress, { ...base, eMax }),
      field: { eMax, name: 'true strain', symbol: 'ε', current: `True strain at fracture ε_f = ${fmt(out('ef'), 3)}` },
    };
  }
  if (t === 'compression') {
    const q = { h0: num(v, 'hc0'), hf: num(v, 'hcf'), d0: p.d0, mu: num(v, 'muC') || 0, K: p.K, n: p.n };
    const eMax = compressionScale(q.h0, q.hf, q.d0, q.mu);
    const d = compressionDrawing(q, progress, { ...base, eMax });
    return { d, spec: { kind: 'press', mu: q.mu, tests: [{ f: compressionFrame(q.h0, q.hf, q.d0, q.mu, progress), load: d.load ?? 0 }] }, field: { eMax, name: 'true strain', symbol: 'ε', current: `Mean true strain ε = ln(h₀/h_f) = ${fmt(Math.log(q.h0 / q.hf), 3)}` } };
  }
  if (t === 'rate') {
    const eMax = rateScale();
    const q = { r1: num(v, 'r1'), s1: num(v, 's1'), r2: num(v, 'r2'), s2: num(v, 's2'), r3: num(v, 'r3'), s3: out('s3'), m: out('m'), C: out('C') };
    const { h0, hf, d0, mu } = RATE_CYL;
    const f = compressionFrame(h0, hf, d0, mu, progress);
    const A = ((Math.PI * d0 * d0) / 4) * (h0 / f.h);
    const hot = true;
    const spec: TestSpec = { kind: 'press', mu, tests: [{ f, hot, load: q.s1 * A, name: `Test 1, ε̇ = ${fmt(q.r1, 3)} s⁻¹` }, { f, hot, load: q.s2 * A, name: `Test 2, ε̇ = ${fmt(q.r2, 3)} s⁻¹` }] };
    return { spec, d: rateDrawing(q, progress, { ...base, eMax, work: hot ? 'hotv' : 'work' }), field: { eMax, name: 'true strain', symbol: 'ε', current: 'Hot compression tests, 30 × 45 mm specimens' } };
  }
  if (t === 'torsion') {
    const q = { r: num(v, 'rT'), t: num(v, 'tT'), l: num(v, 'lT'), T: num(v, 'Tq'), phiDeg: num(v, 'phiT'), turns: num(v, 'turnsF') || 0, tau: out('tau'), gamma: out('gamma'), G: out('G') };
    const eMax = torsionScale(q);
    return { spec: { kind: 'torsion', f: torsionFrame(q.r, q.l, q.phiDeg, q.turns, progress), r: q.r, t: q.t, l: q.l, T: q.T }, d: torsionDrawing(q, progress, { ...base, eMax }), field: { eMax, name: 'shear strain', symbol: 'γ', current: q.turns > 0 ? `Shear strain at fracture γ_f = ${fmt(out('gf'), 3)}` : `Elastic shear strain γ = ${fmt(q.gamma, 3)}` } };
  }
  if (t === 'hardness') return { spec: { kind: 'brinell', f: hardnessFrame(num(v, 'Dball'), num(v, 'dInd'), progress), D: num(v, 'Dball'), d: num(v, 'dInd'), P: num(v, 'Pkg') }, d: brinellDrawing({ D: num(v, 'Dball'), d: num(v, 'dInd'), P: num(v, 'Pkg'), HB: out('HB'), UTS: out('UTS'), Yann: out('Yann'), Ycw: out('Ycw'), Ytest: num(v, 'Ymeas') || 0 }, progress, base) };
  if (t === 'vickers_rockwell') return { spec: { kind: 'diamond', v: vickersFrame(num(v, 'd1v'), progress), r: rockwellFrame(num(v, 'HRCin'), progress), d: num(v, 'd1v'), P: num(v, 'Pv') }, d: vickersDrawing({ P: num(v, 'Pv'), d: num(v, 'd1v'), HV: out('HV'), hV: out('hV'), HRC: num(v, 'HRCin') }, progress, base) };
  if (t === 'fatigue') {
    const finite = num(v, 'Sqf') > num(v, 'Sef');
    const x0 = Math.log10(num(v, 'N1f')) - 0.5;
    const spec: TestSpec = { kind: 'fatigue', f: fatigueFrame(x0, finite ? Math.log10(out('Nf')) : Math.max(Math.log10(num(v, 'N2f')), Math.log10(out('Nf'))) + 1, finite, progress) };
    return { spec, d: fatigueDrawing({ N1: num(v, 'N1f'), S1: num(v, 'S1f'), N2: num(v, 'N2f'), S2: num(v, 'S2f'), Se: num(v, 'Sef'), Sq: num(v, 'Sqf'), Nf: out('Nf'), finite, x0 }, progress, base) };
  }
  const c: CreepParams = { e0: num(v, 'eps0c'), e1: num(v, 'eps1c'), tau: num(v, 'tau1c'), rate: num(v, 'epsDotMin'), tr: num(v, 'tRupt') };
  const eMax = creepScale(c);
  const hot = num(v, 'Tc') > 525; // a metal starts to glow here
  return {
    spec: { kind: 'creep', f: creepFrame(c, progress), hot, W: num(v, 'sigmaC') * 78.54 },
    d: creepDrawing({ ...c, T: num(v, 'Tc'), sigma: num(v, 'sigmaC'), homol: out('homol'), t3: out('t3') }, progress, { ...base, eMax }, hot),
    field: { eMax, name: 'true strain', symbol: 'ε', current: `Creep rupture strain ε_r = ${fmt(out('eRupt'), 3)}` },
  };
}

function TensileView({ values, material, progress, result }: ViewProps) {
  const [strain, setStrain] = useState(false);
  if (!result.ok) return <div className="view-empty">{tr('Adjust the test inputs to a physically valid set to preview the test.')}</div>;
  const out = (k: string) => result.outputs.find((o) => o.key === k)?.value ?? NaN;
  const { d, field } = buildDrawing(values, material, out, progress, strain);
  const t = str(values, 'testType') || 'tensile';
  const named = usesMaterial(tensileModule, values);
  return (
    <div className="proc-view">
      <Sheet W={W} H={d.H} view={d.view} scale={d.scale} pal={getMetalPalette(material, false)} shapes={d.shapes} label={named ? `${t} test of ${material.name}` : `${t} test`} />
      {d.stages && <StageStrip stages={d.stages} progress={progress} />}
      <Hud items={named ? [['Material', material.name], ...d.hud] : d.hud} />
      {field && <ContourBar show={strain} onToggle={() => setStrain((s) => !s)} symbol={field.symbol} name={field.name} current={field.current} max={field.eMax} />}
    </div>
  );
}

/** Drawn geometry for the invariant tests: the gage section (tension, creep) or the cylinder (compression) is conserved. */
function frame(v: Values, m: Material, progress: number): FrameProbe {
  const p = readTensile(v, m);
  const t = p.testType ?? 'tensile';
  const gage = (f: TensionFrame) => [{ kind: 'revolve' as const, axisY: 0, pts: [...f.profile, { x: f.xR, y: 0 }, { x: f.xL, y: 0 }] }];
  if (t === 'tensile' || t === 'raw') {
    const f = tensionFrame(p.l0, p.d0, p.lf, p.df, t === 'raw' ? Math.log(num(v, 'lu') / p.l0) : Math.max(0, p.n - (p.epsPre ?? 0)), progress, true);
    return {
      phase: f.phase,
      material: gage(f),
      schematic: f.schematic,
      final: [
        { name: 'gage length', drawnMm: (f.xR - f.xL) / f.k, expectedMm: p.lf },
        { name: 'neck diameter', drawnMm: (2 * Math.min(...f.profile.map((q) => q.y))) / f.k, expectedMm: p.df },
      ],
    };
  }
  if (t === 'point') {
    const q = readReading(v, p, m.UTS);
    const { f } = readingFrame({ l0: p.l0, d0: p.d0, l: q.lDraw, lPerm: q.lPerm }, progress);
    return { material: gage(f), final: [{ name: 'length after unloading', drawnMm: (f.xR - f.xL) / f.k, expectedMm: q.lPerm }] };
  }
  if (t === 'creep') {
    const f = creepFrame({ e0: num(v, 'eps0c'), e1: num(v, 'eps1c'), tau: num(v, 'tau1c'), rate: num(v, 'epsDotMin'), tr: num(v, 'tRupt') }, progress);
    return { material: gage(f), schematic: f.notToScale };
  }
  if (t === 'compression' || t === 'rate') {
    const [h0, hf, d0, mu] = t === 'rate' ? [45, 30, 30, 0.1] : [num(v, 'hc0'), num(v, 'hcf'), p.d0, num(v, 'muC') || 0];
    const f = compressionFrame(h0, hf, d0, mu, progress);
    const side = linspace(0, 1, 41).map((u) => ({ x: barrelRadius(f.rEnd, f.ctrl, u), y: -u * f.hPx }));
    return { phase: f.phase, material: [{ kind: 'revolve', axisX: 0, pts: [{ x: 0, y: 0 }, ...side, { x: 0, y: -f.hPx }] }], final: [{ name: 'height', drawnMm: f.hPx / f.scale, expectedMm: hf }] };
  }
  return {};
}

export const tensileModule: ProcessModule = {
  id: 'tensile',
  name: 'Material Testing: Tension, Compression, Torsion, Hardness, Fatigue & Creep',
  category: 'materials',
  chapter: 'Material Mechanics',
  summary:
    'Engineering and true stress/strain, %EL and %RA, Considère necking (ε = n) and UTS = Knⁿe⁻ⁿ, specific energy and toughness, prior cold work; ' +
    'K and n from two load–length readings, multi-point least-squares regression, or a raw record; compression (frictionless & frictional); ' +
    'thin-walled torsion; Brinell, Vickers (136° diamond) & Rockwell C hardness; fatigue S–N curves & endurance limit; high-temperature creep; ' +
    'and strain-rate sensitivity m and C.',
  inputs,
  materialProps,
  defaultMaterial: 'steel_lowc',
  starts: {
    compression: { values: { hc0: 25, hcf: 15 } }, // twice as high as wide: taller specimens buckle
    torsion: { values: { phiT: 0.14 } },
    vickers_rockwell: { values: { d1v: 0.217 } }, // as hard as the 40 HRC next to it
  },
  compute,
  duration: () => 8,
  charts,
  frame,
  solid: (v, m, progress, opts) => {
    const r = compute(v, m);
    const { d, field, spec } = buildDrawing(v, m, (k) => r.outputs.find((o) => o.key === k)?.value ?? NaN, progress, opts.strain);
    return testSolid(spec, d, field, opts);
  },
  practice: (op) => {
    const rules: Record<string, PracticeRule> = {
      fit2: { still: ['l0', 'l1', 'l2'] },
      fit_ls: { together: ['fs1', 'fs2', 'fs3'], still: ['fe1', 'fe2', 'fe3'], silent: ['fe4'] },
      raw: { still: ['l0', 'lu'] },
      hardness: { keep: ['Dball', 'Pkg'] }, // the standard ball and load
      vickers_rockwell: { ask: ['HV', 'hV'] },
      fatigue: { keep: ['N1f', 'N2f', 'Nqf'], facts: [{ label: 'S–N line', value: 'straight for σ against log₁₀ N' }] },
      creep: { ask: ['homol'] },
      rate: { keep: ['r1', 'r2', 'r3'] },
    };
    return rules[op] ?? {};
  },
  View: TensileView,
};
