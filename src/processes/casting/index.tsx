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
import { fmt, scaleForce, texNum, texQ, texScaled } from '../../core/format';
import { clamp, linspace } from '../../core/numeric';
import { Hud, Sheet, StageStrip } from '../../components/svg/SceneView';
import { H, W, castingDrawing, type CastCtx } from './draw';
import { castingFrame } from './frame';
import { castingSolid } from './solid';
import { holeDepth } from './scene';
import { num, str } from '../../core/values';
import type { Material } from '../../materials/materials';
import { tr } from '../../i18n';

/**
 * Metal casting (Kalpakjian Ch. 5).
 *   v = c√(2gh),  Q = A v,  t_fill = V/Q,  A1/A2 = √(h2/h1),  Re = vDρ/η (<2000 laminar, 2000–20 000 mixed, >20 000 turbulent)
 *   Chvorinov t_s = C (V/A)ⁿ,  riser: (V/A)_riser > (V/A)_casting,  V_casting = V_poured (1 − s),  yield = m_casting / m_poured
 */

type CastingShape = 'cube' | 'cylinder' | 'sphere' | 'plate' | 'custom';
type CastingProcessType =
  | 'sand'
  | 'shell_investment'
  | 'permanent_mold'
  | 'die_casting'
  | 'hot_chamber'
  | 'squeeze'
  | 'vacuum'
  | 'slush'
  | 'centrifugal'
  | 'continuous';

const SHAPES: CastingShape[] = ['cylinder', 'cube', 'sphere', 'plate', 'custom'];
const TYPES: CastingProcessType[] = [
  'sand',
  'shell_investment',
  'permanent_mold',
  'die_casting',
  'hot_chamber',
  'squeeze',
  'vacuum',
  'slush',
  'centrifugal',
  'continuous',
];

export interface CastingParams {
  castType?: CastingProcessType;
  shape: CastingShape;
  a: number;
  b: number;
  cDim: number;
  Dcast: number;
  holeD: number;
  /** depth of a blind hole, mm (0 = through; gravity castings only) */
  holeL?: number;
  /** custom shape: volume (mm³) and cooling surface (mm²) */
  Vc?: number;
  Ac?: number;
  h1: number;
  h2: number;
  gateMode?: 'diameter' | 'flow' | 'reynolds' | 'poured';
  Dgate: number;
  /** target flow rate, cm³/s (gateMode = flow) */
  Qtarget?: number;
  /** largest Reynolds number (gateMode = reynolds) */
  ReGate?: number;
  /** measured pour: volume (cm³) and time (s) (gateMode = poured) */
  Vpour?: number;
  tPour?: number;
  cLoss: number;
  eta: number;
  /** volume poured through the sprue, cm³ (0 = casting + riser) */
  Vfill?: number;
  /** mold constant, given or calculated from the timed casting */
  Cmold: number;
  /** timed casting that gives C (undefined = C is given) */
  ref?: { name: string; V: number; A: number; t: number };
  nChv: number;
  Driser: number;
  Hriser: number;
  riserType?: 'side' | 'top';
  riserMargin?: number; // %
  shrinkage: number;
  /** gating volume, cm³ (0 = tapered sprue only) */
  Vgating?: number;
  pDie?: number; // MPa
  AprojDie?: number; // mm²
  clampMargin?: number; // %
  Ncent?: number; // rpm
  GFtarget?: number;
  /** continuous casting speed, m/min */
  vc?: number;
  /** length of the water-cooled mould of the strand, m */
  Lmould?: number;
  /** vacuum casting */
  Dpour?: number;
  pourFrac?: number;
  ReTarget?: number;
  /** slush casting dwell fraction of t_s */
  slushFrac: number;
  density: number;
}

/** Casting with a measured freezing time: its V/A gives the mold constant. */
function timedCasting(v: Values): CastingParams['ref'] {
  const [D, h, a, b, t] = ['refD', 'refH', 'refA', 'refB', 'tRef'].map((key) => num(v, key));
  switch (str(v, 'Cfrom')) {
    case 'cylinder':
      return { name: `Ø${fmt(D, 4)} × ${fmt(h, 4)} mm cylinder`, V: (Math.PI * D * D * h) / 4, A: Math.PI * D * h + (Math.PI * D * D) / 2, t };
    case 'block':
      return { name: `${fmt(a, 4)} × ${fmt(b, 4)} × ${fmt(h, 4)} mm block`, V: a * b * h, A: 2 * (a * b + b * h + a * h), t };
    case 'sphere':
      return { name: `Ø${fmt(D, 4)} mm sphere`, V: (Math.PI * D ** 3) / 6, A: Math.PI * D * D, t };
    default:
      return undefined;
  }
}

/** Geometry of the casting: a spinning mould makes tubes, a strand has a section of its own. */
const shapeOf = (v: Values): string => (ctIs(v, 'centrifugal') ? 'cylinder' : str(v, ctIs(v, 'continuous') ? 'section' : 'shape'));

export function readCasting(v: Values, m: Material): CastingParams {
  const ct = str(v, 'castType');
  const sh = shapeOf(v);
  const gm = str(v, 'gateMode');
  const ref = timedCasting(v);
  return {
    castType: (TYPES as string[]).includes(ct) ? (ct as CastingProcessType) : 'sand',
    shape: (SHAPES as string[]).includes(sh) ? (sh as CastingShape) : 'cylinder',
    a: num(v, 'a'),
    b: num(v, 'b'),
    cDim: num(v, 'cDim'),
    Dcast: num(v, 'Dcast'),
    holeD: ctIs(v, 'slush', 'continuous') ? 0 : num(v, 'holeD') || 0,
    holeL: gravity(v) ? num(v, 'holeL') || 0 : 0,
    Vc: num(v, 'Vc'),
    Ac: num(v, 'Ac'),
    h1: num(v, 'h1'),
    h2: num(v, 'h2'),
    gateMode: gm === 'flow' || gm === 'reynolds' || gm === 'poured' ? gm : 'diameter',
    Dgate: num(v, 'Dgate'),
    Qtarget: num(v, 'Qtarget'),
    ReGate: num(v, 'ReGate'),
    Vpour: num(v, 'Vpour'),
    tPour: num(v, 'tPour'),
    cLoss: num(v, 'cLoss'),
    eta: num(v, 'eta'),
    Vfill: num(v, 'Vfill') || 0,
    Cmold: ref ? ref.t / Math.pow(ref.V / ref.A, num(v, 'nChv')) : num(v, 'Cmold'),
    ref,
    nChv: num(v, 'nChv'),
    Driser: num(v, 'Driser'),
    Hriser: num(v, 'Hriser'),
    riserType: str(v, 'riserType') === 'top' ? 'top' : 'side',
    riserMargin: num(v, 'riserMargin') || 0,
    shrinkage: num(v, 'shrinkage'),
    Vgating: num(v, 'Vgating') || 0,
    pDie: num(v, 'pDie'),
    AprojDie: num(v, 'AprojDie'),
    clampMargin: num(v, 'clampMargin') || 0,
    Ncent: num(v, 'Ncent'),
    GFtarget: num(v, 'GFtarget'),
    vc: num(v, 'vc') || 1,
    Lmould: num(v, 'Lmould'),
    Dpour: num(v, 'Dpour') || 60,
    pourFrac: num(v, 'pourFrac') || 0.1,
    ReTarget: num(v, 'ReTarget') || 2000,
    slushFrac: clamp(num(v, 'slushFrac') || 0.04, 0.001, 0.95),
    density: m.density,
  };
}

export interface CastingSolution {
  Vcast: number;
  Acast: number;
  modCast: number;
  Vriser: number;
  Ariser: number;
  modRiser: number;
  modRiserReq: number;
  DriserReq: number;
  A2: number;
  D2: number;
  A1: number;
  D1: number;
  vGate: number;
  Q: number;
  Q_cm3s: number;
  Re: number;
  regime: 'Laminar' | 'Mixed (transitional)' | 'Turbulent';
  Vfill: number;
  tFill: number;
  /** gauge pressure at the top of a STRAIGHT sprue (negative → aspiration), Pa */
  pTopStraight: number;
  tsCast: number;
  tsRiser: number;
  Vfeed: number;
  Vsprue: number;
  Vgating: number;
  VpouredReq: number;
  yieldPct: number;
}

/** Change of V and A by a cored hole Ø d: a through hole opens two faces, the bottom of a blind hole replaces its opening. */
function bored(p: CastingParams, h: number, V: number, A: number): { V: number; A: number } {
  const r = p.holeD / 2;
  const L = holeDepth(p, h);
  return { V: V - Math.PI * r * r * L, A: A + 2 * Math.PI * r * L - (L < h ? 0 : 2 * Math.PI * r * r) };
}

export function castingGeometry(p: CastingParams): { V: number; A: number } {
  if (p.shape === 'custom') return { V: p.Vc ?? 0, A: p.Ac ?? 0 };
  if (p.shape === 'cube') {
    const V0 = Math.pow(p.a, 3);
    const A0 = 6 * p.a * p.a;
    return p.holeD > 0 && p.holeD < p.a ? bored(p, p.a, V0, A0) : { V: V0, A: A0 };
  }
  if (p.shape === 'cylinder') {
    const R = p.Dcast / 2;
    const h = p.cDim;
    const V0 = Math.PI * R * R * h;
    const A0 = 2 * Math.PI * R * R + 2 * Math.PI * R * h;
    return p.holeD > 0 && p.holeD < p.Dcast ? bored(p, h, V0, A0) : { V: V0, A: A0 };
  }
  if (p.shape === 'sphere') {
    const R = p.Dcast / 2;
    return { V: (4 / 3) * Math.PI * Math.pow(R, 3), A: 4 * Math.PI * R * R };
  }
  const V0 = p.a * p.b * p.cDim;
  const A0 = 2 * (p.a * p.b + p.b * p.cDim + p.a * p.cDim);
  return p.holeD > 0 && p.holeD < Math.min(p.a, p.b) ? bored(p, p.cDim, V0, A0) : { V: V0, A: A0 };
}

/** Height of the part along the cored hole. */
const partHeight = (p: CastingParams): number => (p.shape === 'cube' ? p.a : p.cDim);

/** True centrifugal castings are tubes: Ø D × L with a bore (the inner surface is free, it does not cool into the mould). */
export function centrifugalTube(p: CastingParams): { D: number; L: number; bore: number; V: number; A: number; assumedBore: boolean } {
  const D = p.Dcast;
  const L = p.cDim;
  const assumedBore = !(p.holeD > 0 && p.holeD < D);
  const bore = assumedBore ? 0.64 * D : p.holeD;
  const R = D / 2;
  const r = bore / 2;
  return { D, L, bore, assumedBore, V: Math.PI * (R * R - r * r) * L, A: 2 * Math.PI * R * L + 2 * Math.PI * (R * R - r * r) };
}

export function solveCasting(p: CastingParams): CastingSolution {
  const g = 9.81;
  // a strand counts per mm of its length: V/A is then A/P of the section
  const strand = strandSection(p);
  const { V: Vcast, A: Acast } = p.castType === 'centrifugal' ? centrifugalTube(p) : p.castType === 'continuous' ? { V: strand.A, A: strand.P } : castingGeometry(p);
  const modCast = Vcast / Acast;
  const n = p.nChv;

  // Riser: a side riser loses heat over its whole surface; a top riser sits on the casting (base excluded).
  const top = p.riserType === 'top';
  const rR = p.Driser / 2;
  const Vriser = Math.PI * rR * rR * p.Hriser;
  const Ariser = 2 * Math.PI * rR * p.Hriser + (top ? 1 : 2) * Math.PI * rR * rR;
  const modRiser = Vriser / Ariser;
  const margin = (p.riserMargin ?? 0) / 100;
  const modRiserReq = modCast * Math.pow(1 + margin, 1 / n);
  const k = p.Hriser / p.Driser; // keep the entered H/D ratio
  const DriserReq = ((4 * k + (top ? 1 : 2)) / k) * modRiserReq;

  // Gating (frictionless taper rule; exit velocity with the discharge coefficient c).
  const vGate = p.cLoss * Math.sqrt(2 * g * (p.h2 / 1000));
  let A2: number;
  if (p.gateMode === 'flow') A2 = ((p.Qtarget ?? 0) * 1000) / (vGate * 1000);
  else if (p.gateMode === 'poured') A2 = ((p.Vpour ?? 0) / (p.tPour ?? NaN)) / vGate; // cm³/s ÷ m/s = mm²
  else if (p.gateMode === 'reynolds') A2 = (Math.PI / 4) * Math.pow((((p.ReGate ?? 0) * p.eta * 1e-3) / (p.density * vGate)) * 1000, 2);
  else A2 = (Math.PI * p.Dgate * p.Dgate) / 4;
  const D2 = Math.sqrt((4 * A2) / Math.PI);
  const A1 = A2 * Math.sqrt(p.h2 / p.h1);
  const D1 = D2 * Math.pow(p.h2 / p.h1, 0.25);
  const Q = A2 * vGate * 1000; // mm³/s
  const Q_cm3s = Q / 1000;
  const Re = (vGate * (D2 / 1000) * p.density) / (p.eta * 1e-3);
  const regime = Re < 2000 ? 'Laminar' : Re <= 20000 ? 'Mixed (transitional)' : 'Turbulent';
  const pTopStraight = p.density * g * (p.h1 / 1000) - 0.5 * p.density * vGate * vGate;

  const poured = p.gateMode === 'poured' ? (p.Vpour ?? 0) * 1000 : 0; // mm³
  const Vfill = poured > 0 ? poured : (p.Vfill ?? 0) > 0 ? (p.Vfill as number) * 1000 : Vcast + Vriser;
  const tFill = Vfill / Q;
  const tsCast = p.Cmold * Math.pow(modCast, n);
  const tsRiser = p.Cmold * Math.pow(modRiser, n);

  const Ls = p.h2 - p.h1;
  const Vsprue = (Ls / 3) * (A1 + A2 + Math.sqrt(A1 * A2));
  const Vgating = (p.Vgating ?? 0) > 0 ? (p.Vgating as number) * 1000 : Vsprue;
  const sFrac = p.shrinkage / 100;
  return {
    Vcast,
    Acast,
    modCast,
    Vriser,
    Ariser,
    modRiser,
    modRiserReq,
    DriserReq,
    A2,
    D2,
    A1,
    D1,
    vGate,
    Q,
    Q_cm3s,
    Re,
    regime,
    Vfill,
    tFill,
    pTopStraight,
    tsCast,
    tsRiser,
    Vfeed: sFrac * Vcast,
    Vsprue,
    Vgating,
    VpouredReq: Vcast / (1 - sFrac),
    yieldPct: (Vcast / (poured > 0 ? poured : Vcast + Vriser + Vgating)) * 100,
  };
}

/** Continuous strand: section modulus A/P, freezing time, metallurgical length and throughput. */
export function strandSection(p: CastingParams) {
  let A: number;
  let P: number;
  if (p.shape === 'plate') {
    A = p.a * p.b;
    P = 2 * (p.a + p.b);
  } else if (p.shape === 'cube') {
    A = p.a * p.a;
    P = 4 * p.a;
  } else {
    A = (Math.PI * p.Dcast * p.Dcast) / 4;
    P = Math.PI * p.Dcast;
  }
  const mod = A / P;
  const ts = p.Cmold * Math.pow(mod, p.nChv);
  const vc = p.vc ?? 1; // m/min
  return { mod, ts, Lmet: (vc / 60) * ts, Q: (A * ((vc * 1000) / 60)) / 1000, A, P };
}

/** Hollow casting when the skin has covered the fraction x of half the smallest dimension: its wall, and its share of the volume. */
export function slushShell(p: CastingParams, x: number): { wall: number; share: number } | undefined {
  if (p.shape === 'custom') return undefined;
  const size = p.shape === 'plate' ? [p.a, p.b, p.cDim] : p.shape === 'cylinder' ? [p.Dcast, p.Dcast, p.cDim] : p.shape === 'sphere' ? [p.Dcast, p.Dcast, p.Dcast] : [p.a, p.a, p.a];
  const wall = (x * Math.min(...size)) / 2;
  return { wall, share: 1 - size.reduce((core, s) => core * (1 - (2 * wall) / s), 1) };
}

const ctIs = (v: Values, ...t: CastingProcessType[]) => (t as string[]).includes(str(v, 'castType') || 'sand');
/** Poured through a sprue, fed by a riser. */
const gravity = (v: Values) => ctIs(v, 'sand', 'shell_investment', 'permanent_mold');
const pressMold = (v: Values) => ctIs(v, 'die_casting', 'hot_chamber', 'squeeze');
const timed = (v: Values) => ['cylinder', 'block', 'sphere'].includes(str(v, 'Cfrom'));
const shapeIs = (v: Values, ...s: CastingShape[]) => (s as string[]).includes(shapeOf(v));
/** Castings whose results depend on the density of the metal. */
const alloyed = (v: Values) => gravity(v) || ctIs(v, 'vacuum', 'centrifugal', 'continuous');
/** Castings with a cored hole; slush castings are hollow without one. */
const cored = (v: Values) => !ctIs(v, 'slush', 'continuous') && shapeIs(v, 'cube', 'cylinder', 'plate');

const inputs: InputField[] = [
  {
    key: 'castType',
    label: 'Casting process',
    group: 'Casting & Cavity',
    kind: 'select',
    default: 'sand',
    options: [
      { value: 'sand', label: 'Sand casting (cope & drag, sprue, riser)' },
      { value: 'shell_investment', label: 'Investment (lost-wax) casting' },
      { value: 'permanent_mold', label: 'Permanent-mold (gravity die) casting' },
      { value: 'die_casting', label: 'Die casting — cold chamber (pressure injection)' },
      { value: 'hot_chamber', label: 'Die casting — hot chamber (gooseneck, Zn/Sn/Pb)' },
      { value: 'squeeze', label: 'Squeeze casting (liquid-metal forging)' },
      { value: 'vacuum', label: 'Counter-gravity vacuum casting' },
      { value: 'slush', label: 'Slush casting (hollow skin solidification)' },
      { value: 'centrifugal', label: 'True centrifugal casting (spinning mold)' },
      { value: 'continuous', label: 'Continuous casting (tundish → water-cooled mold)' },
    ],
  },
  {
    key: 'shape',
    label: 'Casting geometry',
    group: 'Casting & Cavity',
    kind: 'select',
    default: 'plate',
    options: [
      { value: 'plate', label: 'Rectangular plate / block a × b × h' },
      { value: 'cylinder', label: 'Cylinder (diameter D, height h)' },
      { value: 'cube', label: 'Cube (side a)' },
      { value: 'sphere', label: 'Sphere (diameter D)' },
      { value: 'custom', label: 'Any part — enter V and A' },
    ],
    showIf: (v) => !ctIs(v, 'centrifugal', 'continuous'),
  },
  {
    key: 'section',
    label: 'Section of the strand',
    group: 'Casting & Cavity',
    kind: 'select',
    default: 'plate',
    options: [
      { value: 'plate', label: 'Slab a × b' },
      { value: 'cube', label: 'Billet or bloom a × a' },
      { value: 'cylinder', label: 'Round Ø D' },
    ],
    showIf: (v) => ctIs(v, 'continuous'),
  },
  { key: 'a', label: 'Length / cube side', symbol: 'a', unit: 'mm', group: 'Casting & Cavity', kind: 'number', min: 0.1, max: 10000, default: 200, showIf: (v) => shapeIs(v, 'cube', 'plate') },
  { key: 'b', label: 'Width', symbol: 'b', unit: 'mm', group: 'Casting & Cavity', kind: 'number', min: 0.1, max: 10000, default: 100, showIf: (v) => shapeIs(v, 'plate') },
  { key: 'Dcast', label: 'Diameter', symbol: 'D', unit: 'mm', group: 'Casting & Cavity', kind: 'number', min: 0.1, max: 10000, default: 120, showIf: (v) => shapeIs(v, 'cylinder', 'sphere') },
  { key: 'cDim', label: 'Height / thickness (tube: its length)', symbol: 'h', unit: 'mm', group: 'Casting & Cavity', kind: 'number', min: 0.1, max: 10000, default: 25, showIf: (v) => shapeIs(v, 'cylinder', 'plate') && !ctIs(v, 'continuous') },
  {
    key: 'holeD',
    label: 'Hole (core) diameter (0 = solid)',
    symbol: 'd_{\\text{core}}',
    unit: 'mm',
    group: 'Casting & Cavity',
    kind: 'number',
    min: 0,
    max: 10000,
    default: 0,
    help: 'A cored hole lowers V and raises the cooling area A, so the casting freezes sooner.',
    showIf: cored,
  },
  {
    key: 'holeL',
    label: 'Depth of the hole (0 = through)',
    symbol: 'l_{\\text{core}}',
    unit: 'mm',
    group: 'Casting & Cavity',
    kind: 'number',
    min: 0,
    max: 10000,
    default: 0,
    help: 'Blind hole: its bottom cools the part as well.',
    showIf: (v) => gravity(v) && cored(v) && num(v, 'holeD') > 0,
  },
  { key: 'Vc', label: 'Casting volume', symbol: 'V', unit: 'mm³', group: 'Casting & Cavity', kind: 'number', min: 0.001, max: 1e12, default: 500000, showIf: (v) => shapeIs(v, 'custom') },
  { key: 'Ac', label: 'Casting cooling surface area', symbol: 'A', unit: 'mm²', group: 'Casting & Cavity', kind: 'number', min: 0.001, max: 1e10, default: 55000, help: 'For a thin rib or plate of thickness t: V/A ≈ t/2.', showIf: (v) => shapeIs(v, 'custom') },
  {
    key: 'h1',
    label: 'Metal level above the sprue top',
    symbol: 'h_1',
    unit: 'mm',
    group: 'Sprue & Gating (gravity pouring)',
    kind: 'number',
    min: 0.1,
    max: 5000,
    default: 40,
    help: 'Both heads are measured down from the liquid surface in the pouring basin.',
    showIf: gravity,
  },
  { key: 'h2', label: 'Head at the sprue base (h₁ + sprue length)', symbol: 'h_2', unit: 'mm', group: 'Sprue & Gating (gravity pouring)', kind: 'number', min: 0.2, max: 10000, default: 200, showIf: gravity },
  {
    key: 'gateMode',
    label: 'Sprue sizing',
    group: 'Sprue & Gating (gravity pouring)',
    kind: 'select',
    default: 'flow',
    showIf: gravity,
    options: [
      { value: 'flow', label: 'Required flow rate Q is given → find the sprue areas' },
      { value: 'diameter', label: 'Sprue base (choke) diameter is given → find Q' },
      { value: 'reynolds', label: 'Reynolds number is given → find the choke / runner diameter' },
      { value: 'poured', label: 'Poured volume and pouring time are given → find Q and the yield' },
    ],
  },
  { key: 'Qtarget', label: 'Required flow rate', symbol: 'Q', unit: 'cm³/s', group: 'Sprue & Gating (gravity pouring)', kind: 'number', min: 0.001, max: 1e7, default: 500, help: '1 L/s = 1000 cm³/s = 10⁻³ m³/s.', showIf: (v) => gravity(v) && str(v, 'gateMode') === 'flow' },
  { key: 'Dgate', label: 'Sprue base (choke) diameter', symbol: 'D_2', unit: 'mm', group: 'Sprue & Gating (gravity pouring)', kind: 'number', min: 0.1, max: 1000, default: 16, showIf: (v) => gravity(v) && str(v, 'gateMode') === 'diameter' },
  { key: 'ReGate', label: 'Reynolds number not to exceed', symbol: '\\text{Re}', group: 'Sprue & Gating (gravity pouring)', kind: 'number', min: 10, max: 1e6, default: 2000, help: 'Laminar flow up to Re = 2000.', showIf: (v) => gravity(v) && str(v, 'gateMode') === 'reynolds' },
  { key: 'Vpour', label: 'Poured liquid volume', symbol: 'V_{\\text{poured}}', unit: 'cm³', group: 'Sprue & Gating (gravity pouring)', kind: 'number', min: 0.0001, max: 1e9, default: 750, help: '1 cm³ = 1000 mm³.', showIf: (v) => gravity(v) && str(v, 'gateMode') === 'poured' },
  { key: 'tPour', label: 'Pouring time', symbol: 't_{\\text{pour}}', unit: 's', group: 'Sprue & Gating (gravity pouring)', kind: 'number', min: 0.001, max: 1e6, default: 1.5, showIf: (v) => gravity(v) && str(v, 'gateMode') === 'poured' },
  { key: 'cLoss', label: 'Friction (discharge) factor', symbol: 'c', group: 'Sprue & Gating (gravity pouring)', kind: 'number', min: 0.05, max: 1, default: 1, help: 'c = 1 frictionless; 0 < c < 1 with friction.', showIf: gravity },
  { key: 'eta', label: 'Melt dynamic viscosity', symbol: '\\eta', unit: 'mPa·s', group: 'Sprue & Gating (gravity pouring)', kind: 'number', min: 0.01, max: 10000, default: 1.5, help: '1 mPa·s = 0.001 Pa·s (Al ≈ 1.5 mPa·s).', showIf: (v) => gravity(v) || ctIs(v, 'vacuum') },
  { key: 'Vfill', label: 'Volume to fill (0 = casting + riser)', symbol: 'V_{\\text{fill}}', unit: 'cm³', group: 'Sprue & Gating (gravity pouring)', kind: 'number', min: 0, max: 1e9, default: 0, help: 'Enter it when the problem gives the mold volume (1 L = 1000 cm³), e.g. including the gating.', showIf: (v) => gravity(v) && str(v, 'gateMode') !== 'poured' },
  {
    key: 'Cfrom',
    label: 'Where C comes from',
    group: 'Solidification & Riser',
    kind: 'select',
    default: 'given',
    options: [
      { value: 'given', label: 'C is given' },
      { value: 'cylinder', label: 'From the freezing time of a cylinder' },
      { value: 'block', label: 'From the freezing time of a block or cube' },
      { value: 'sphere', label: 'From the freezing time of a sphere' },
    ],
  },
  { key: 'tRef', label: 'Measured freezing time of that casting', symbol: 't_{\\text{ref}}', unit: 's', group: 'Solidification & Riser', kind: 'number', min: 0.001, max: 1e7, default: 240, help: 'Same alloy and mould as the part above.', showIf: timed },
  { key: 'refD', label: 'Diameter of the timed casting', symbol: 'D_{\\text{ref}}', unit: 'mm', group: 'Solidification & Riser', kind: 'number', min: 0.1, max: 10000, default: 60, showIf: (v) => ['cylinder', 'sphere'].includes(str(v, 'Cfrom')) },
  { key: 'refA', label: 'Length of the timed casting', symbol: 'a_{\\text{ref}}', unit: 'mm', group: 'Solidification & Riser', kind: 'number', min: 0.1, max: 10000, default: 60, showIf: (v) => str(v, 'Cfrom') === 'block' },
  { key: 'refB', label: 'Width of the timed casting', symbol: 'b_{\\text{ref}}', unit: 'mm', group: 'Solidification & Riser', kind: 'number', min: 0.1, max: 10000, default: 60, showIf: (v) => str(v, 'Cfrom') === 'block' },
  { key: 'refH', label: 'Height of the timed casting', symbol: 'h_{\\text{ref}}', unit: 'mm', group: 'Solidification & Riser', kind: 'number', min: 0.1, max: 10000, default: 60, showIf: (v) => ['cylinder', 'block'].includes(str(v, 'Cfrom')) },
  { key: 'Cmold', label: 'Mold constant', symbol: 'C', unit: 's/mm²', group: 'Solidification & Riser', kind: 'number', min: 0.0001, max: 1000, default: 2.5, help: 'Sand ≈ 2–3 s/mm²; metal (permanent) molds are much smaller (e.g. 0.4). Units s/mm² when n = 2.', showIf: (v) => !timed(v) },
  { key: 'nChv', label: 'Chvorinov exponent', symbol: 'n', group: 'Solidification & Riser', kind: 'number', min: 1, max: 3, default: 2 },
  {
    key: 'riserType',
    label: 'Riser type',
    group: 'Solidification & Riser',
    kind: 'select',
    default: 'side',
    showIf: gravity,
    options: [
      { value: 'side', label: 'Side riser — whole surface cools' },
      { value: 'top', label: 'Top riser — base sits on the casting (not a cooling surface)' },
    ],
  },
  { key: 'Driser', label: 'Riser diameter', symbol: 'D_r', unit: 'mm', group: 'Solidification & Riser', kind: 'number', min: 0.1, max: 10000, default: 61, showIf: gravity },
  { key: 'Hriser', label: 'Riser height', symbol: 'H_r', unit: 'mm', group: 'Solidification & Riser', kind: 'number', min: 0.1, max: 10000, default: 61, showIf: gravity },
  {
    key: 'riserMargin',
    label: 'Riser must freeze later by',
    symbol: '\\Delta t',
    unit: '%',
    group: 'Solidification & Riser',
    kind: 'number',
    min: 0,
    max: 500,
    default: 25,
    help: 'Designs the riser diameter (same H/D) so that t_riser = (1 + Δt) t_casting.',
    showIf: gravity,
  },
  { key: 'shrinkage', label: 'Solidification shrinkage', symbol: 's', unit: '%', group: 'Solidification & Riser', kind: 'number', min: 0, max: 30, default: 3, help: 'Liquid-to-solid volume contraction (steel ≈ 3 %, Al ≈ 7 %).', showIf: (v) => gravity(v) || ctIs(v, 'vacuum', 'squeeze') },
  { key: 'Vgating', label: 'Gating volume: sprue + runner + gate (0 = sprue only)', symbol: 'V_{\\text{gating}}', unit: 'cm³', group: 'Solidification & Riser', kind: 'number', min: 0, max: 1e9, default: 60, showIf: (v) => gravity(v) && str(v, 'gateMode') !== 'poured' },
  { key: 'pDie', label: 'Cavity (injection / squeeze) pressure', symbol: 'p', unit: 'MPa', group: 'Die / Squeeze Casting', kind: 'number', min: 0.1, max: 500, default: 60, showIf: pressMold },
  { key: 'AprojDie', label: 'Projected area incl. runners & overflows', symbol: 'A_{\\text{proj}}', unit: 'mm²', group: 'Die / Squeeze Casting', kind: 'number', min: 1, max: 1e8, default: 22000, showIf: pressMold },
  { key: 'clampMargin', label: 'Safety margin on the clamping force', symbol: 'k', unit: '%', group: 'Die / Squeeze Casting', kind: 'number', min: 0, max: 200, default: 20, showIf: pressMold },
  { key: 'Dpour', label: 'Pouring channel diameter', symbol: 'D_p', unit: 'mm', group: 'Vacuum Casting', kind: 'number', min: 1, max: 1000, default: 60, showIf: (v) => ctIs(v, 'vacuum') },
  { key: 'pourFrac', label: 'Pouring time / solidification time (t_pour / t_s)', symbol: 'f_p', group: 'Vacuum Casting', kind: 'number', min: 0.01, max: 1, default: 0.1, help: 'Pour well before the metal freezes, e.g. t_pour = 0.1 t_s.', showIf: (v) => ctIs(v, 'vacuum') },
  { key: 'ReTarget', label: 'Max laminar Reynolds number in runner', symbol: '\\text{Re}_{\\max}', group: 'Vacuum Casting', kind: 'number', min: 100, max: 20000, default: 2000, showIf: (v) => ctIs(v, 'vacuum') },
  { key: 'slushFrac', label: 'Dwell fraction before draining (t / t_s)', symbol: 'f_d', group: 'Slush Casting', kind: 'number', min: 0.001, max: 0.9, default: 0.04, help: 'Solid skin fraction ≈ √(t / t_s) before molten core is poured out.', showIf: (v) => ctIs(v, 'slush') },
  { key: 'vc', label: 'Casting (withdrawal) speed', symbol: 'v_c', unit: 'm/min', group: 'Continuous Casting', kind: 'number', min: 0.01, max: 20, default: 1.5, showIf: (v) => ctIs(v, 'continuous') },
  { key: 'Lmould', label: 'Length of the water-cooled mould', symbol: 'L_{\\text{mould}}', unit: 'm', group: 'Continuous Casting', kind: 'number', min: 0.05, max: 5, default: 0.8, showIf: (v) => ctIs(v, 'continuous') },
  { key: 'Ncent', label: 'Mold rotational speed', symbol: 'N', unit: 'rpm', group: 'Centrifugal Casting', kind: 'number', min: 1, max: 20000, default: 800, showIf: (v) => ctIs(v, 'centrifugal') },
  { key: 'GFtarget', label: 'Target G-factor', symbol: 'GF', group: 'Centrifugal Casting', kind: 'number', min: 1, max: 500, default: 60, help: 'Horizontal true centrifugal casting typically uses GF ≈ 60–80.', showIf: (v) => ctIs(v, 'centrifugal') },
];

function compute(v: Values, m: Material): ComputeResult {
  const p = readCasting(v, m);
  const fail = (message: string): ComputeResult => ({ ok: false, outputs: [], steps: [], warnings: [{ level: 'error', message }] });
  const isGravity = gravity(v);
  if (isGravity && !(p.h2 > p.h1 && p.h1 > 0)) return fail('The head at the sprue base h₂ must be larger than h₁ (h₂ = h₁ + sprue length).');
  const sol = solveCasting(p);
  if (!(sol.Vcast > 0 && sol.Acast > 0)) return fail('Casting volume and area must be positive (the core must be smaller than the part).');
  if (isGravity && !(sol.Q > 0)) return fail('The flow rate must be positive.');

  const warnings: Warning[] = [];
  const steps: Step[] = [];
  const outputs: OutputValue[] = [];
  const n = p.nChv;

  if (p.ref) {
    const M = p.ref.V / p.ref.A;
    steps.push({
      title: `Mold constant from the timed casting (${p.ref.name})`,
      tex:
        `\\left(\\frac{V}{A}\\right)_{\\text{ref}} = \\frac{${texNum(p.ref.V)}}{${texNum(p.ref.A)}} = ${texQ(M, 'mm')}\\\\` +
        `C = \\frac{t_{\\text{ref}}}{(V/A)_{\\text{ref}}^{\\,n}} = \\frac{${texNum(p.ref.t)}}{${texNum(M)}^{${texNum(n)}}} = ${texNum(p.Cmold)}${n === 2 ? `\\;\\text{s/mm}^2 = ${texNum(p.Cmold / 60)}\\;\\text{min/mm}^2` : ''}`,
      note: 'C depends on the mould, the alloy and the temperature only, so it is the same for the part.',
    });
    outputs.push({ key: 'C', label: 'Mold constant', symbol: 'C', value: p.Cmold, unit: 's/mm²' });
  }

  // Geometry & Chvorinov
  if (p.castType === 'continuous') {
    const st = strandSection(p);
    const vc = (p.vc ?? 1) / 60; // m/s
    const thick = p.shape === 'plate' ? Math.min(p.a, p.b) : p.shape === 'cube' ? p.a : p.Dcast;
    const tMould = (p.Lmould ?? 0) / vc;
    const shell = (thick / 2) * Math.min(1, Math.pow(tMould / st.ts, 1 / n));
    const mass = (p.density * st.Q * 3600) / 1e9; // t/h
    steps.push(
      {
        title: '1. Strand: freezing time and metallurgical length',
        tex:
          `A = ${texQ(st.A, 'mm^2')}, \\qquad P = ${texQ(st.P, 'mm')}, \\qquad \\frac{A}{P} = ${texQ(st.mod, 'mm')}\\\\` +
          `t_s = C\\left(\\frac{A}{P}\\right)^n = ${texNum(p.Cmold)}\\times ${texNum(st.mod)}^{${texNum(n)}} = ${texQ(st.ts, 's')} = ${texQ(st.ts / 60, 'min')}\\\\` +
          `L_{\\text{met}} = v_c t_s = ${texNum(vc)}\\times ${texNum(st.ts)} = ${texQ(st.Lmet, 'm')}`,
        note: 'One mm of the strand has the volume A and cools through the surface P, so V/A becomes A/P. The liquid pool inside the strand is as long as the strand travels while its centre freezes.',
      },
      {
        title: '2. Solid shell at the end of the mould',
        tex:
          `t = \\frac{L_{\\text{mould}}}{v_c} = ${texQ(tMould, 's')}` +
          (tMould < st.ts ? `, \\qquad d = \\frac{${texNum(thick)}}{2}\\left(\\frac{t}{t_s}\\right)^{1/n} = ${texQ(shell, 'mm')}` : ` \\ge t_s \\implies d = \\frac{${texNum(thick)}}{2} = ${texQ(shell, 'mm')}`),
        note:
          tMould < st.ts
            ? 'Below the mould the shell alone holds the liquid pool. If it is too thin, it tears and the metal breaks out: cast more slowly.'
            : 'The strand is solid right through before it leaves the mould: it can be cast faster.',
      },
      {
        title: '3. Metal throughput',
        tex: `Q = A\\,v_c = ${texQ(st.Q, 'cm^3/s')}, \\qquad \\dot m = \\rho\\,Q = ${texQ(mass, 't/h')}`,
        note: 'The nozzle of the tundish delivers the same flow, so that the level in the mould stays constant.',
      },
    );
    outputs.push(
      { key: 'tsStrand', label: 'Strand freezing time (section)', symbol: 't_s', value: st.ts, unit: 's', primary: true },
      { key: 'Lmet', label: 'Metallurgical length v_c·t_s', symbol: 'L_{\\text{met}}', value: st.Lmet, unit: 'm', primary: true },
      { key: 'shell', label: 'Shell thickness at the end of the mould', symbol: 'd', value: shell, unit: 'mm', primary: true },
      { key: 'Qstrand', label: 'Metal throughput A·v_c', symbol: 'Q', value: st.Q, unit: 'cm³/s' },
      { key: 'mass', label: 'Metal cast per hour', symbol: '\\dot m', value: mass, unit: 't/h', primary: true },
    );
  } else {
    steps.push({
      title: `1. Casting modulus & solidification time (Chvorinov)`,
      tex:
        `V = ${texQ(sol.Vcast, 'mm^3')}, \\qquad A = ${texQ(sol.Acast, 'mm^2')}, \\qquad \\frac{V}{A} = ${texQ(sol.modCast, 'mm')}\\\\` +
        `t_s = C\\left(\\frac{V}{A}\\right)^n = ${texNum(p.Cmold)}\\times ${texNum(sol.modCast)}^{${texNum(n)}} = ${texQ(sol.tsCast, 's')} = ${texQ(sol.tsCast / 60, 'min')}`,
      note:
        p.holeD > 0 && holeDepth(p, partHeight(p)) < partHeight(p) && p.shape !== 'sphere' && p.shape !== 'custom'
          ? `Blind hole Ø${fmt(p.holeD, 4)} × ${fmt(holeDepth(p, partHeight(p)), 4)} mm: V loses πr²l; A gains the wall 2πrl, the bottom of the hole replaces its opening.`
          : p.shape === 'cube'
            ? 'Cube: V/A = a/6 (without a core).'
            : p.castType === 'centrifugal'
              ? 'Tube: the metal cools through the outer surface and the two ends; the free inner surface touches only air.'
              : p.shape === 'cylinder'
                ? 'Cylinder: V/A = rh/[2(r + h)] (without a core).'
                : p.shape === 'sphere'
                  ? 'Sphere: V/A = r/3.'
                  : undefined,
    });
    outputs.push(
      { key: 'V', label: 'Casting volume', symbol: 'V', value: sol.Vcast / 1000, unit: 'cm³' },
      { key: 'modC', label: 'Casting modulus V/A', symbol: '(V/A)_c', value: sol.modCast, unit: 'mm' },
      { key: 'tsC', label: 'Casting solidification time', symbol: 't_{s}', value: sol.tsCast, unit: 's', primary: true },
    );
  }

  if (isGravity) {
    const top = p.riserType === 'top';
    steps.push({
      title: '2. Riser check & riser design',
      tex:
        `V_r = \\frac{\\pi D_r^2 H_r}{4} = ${texQ(sol.Vriser, 'mm^3')}, \\qquad A_r = \\pi D_r H_r + ${top ? '' : '2'}\\frac{\\pi D_r^2}{4} = ${texQ(sol.Ariser, 'mm^2')}\\\\` +
        `\\left(\\frac{V}{A}\\right)_r = ${texQ(sol.modRiser, 'mm')}, \\qquad t_{s,r} = C\\left(\\frac{V}{A}\\right)_r^n = ${texQ(sol.tsRiser, 's')}\\\\` +
        `t_{s,r} = (1 + ${texNum((p.riserMargin ?? 0) / 100)})\\,t_{s,c} \\implies \\left(\\frac{V}{A}\\right)_{r,\\text{req}} = ${texNum(sol.modCast)}\\times ${texNum(1 + (p.riserMargin ?? 0) / 100)}^{1/${texNum(n)}} = ${texQ(sol.modRiserReq, 'mm')}\\\\` +
        `H/D = ${texNum(p.Hriser / p.Driser)}: \\; \\left(\\frac{V}{A}\\right)_r = \\frac{(H/D)\\,D}{4(H/D) + ${top ? 1 : 2}} \\implies D_{r,\\text{req}} = ${texQ(sol.DriserReq, 'mm')}`,
      note: `For H = D: a side riser has V/A = D/6 (top riser: D/5). The mold constant C cancels in the comparison.`,
    });
    outputs.push(
      { key: 'modR', label: 'Riser modulus V/A', symbol: '(V/A)_r', value: sol.modRiser, unit: 'mm' },
      { key: 'tsR', label: 'Riser solidification time', symbol: 't_{s,r}', value: sol.tsRiser, unit: 's' },
      { key: 'Dreq', label: `Required riser diameter (H/D = ${fmt(p.Hriser / p.Driser, 3)})`, symbol: 'D_{r,\\text{req}}', value: sol.DriserReq, unit: 'mm', primary: true },
    );
    const need = sol.tsCast * (1 + (p.riserMargin ?? 0) / 100);
    if (sol.tsRiser < need * (1 - 1e-6)) {
      warnings.push({
        level: 'warn',
        message: `Riser freezes too early: t_s,riser = ${fmt(sol.tsRiser, 4)} s < ${fmt(need, 4)} s required. Use D_r ≥ ${fmt(sol.DriserReq, 4)} mm (same H/D) — otherwise a shrinkage cavity forms in the casting.`,
      });
    } else {
      warnings.push({ level: 'info', message: `Riser OK: t_s,riser = ${fmt(sol.tsRiser, 4)} s ≥ ${fmt(need, 4)} s (casting ${fmt(sol.tsCast, 4)} s + ${p.riserMargin} %).` });
    }
    steps.push({
      title: '3. Shrinkage feeding, poured volume & casting yield',
      tex:
        `V_{\\text{feed}} = s\\,V = ${texNum(p.shrinkage / 100)}\\times ${texNum(sol.Vcast)} = ${texQ(sol.Vfeed, 'mm^3')} \\;(\\text{riser holds } ${texQ(sol.Vriser, 'mm^3')})\\\\` +
        `V_{\\text{casting}} = V_{\\text{poured}}(1 - s) \\implies V_{\\text{poured}} = \\frac{${texNum(sol.Vcast)}}{1 - ${texNum(p.shrinkage / 100)}} = ${texQ(sol.VpouredReq, 'mm^3')}\\\\` +
        (p.gateMode === 'poured'
          ? `\\text{yield} = \\frac{V_{\\text{casting}}}{V_{\\text{poured, given}}} = \\frac{${texNum(sol.Vcast)}}{${texNum(sol.Vfill)}} = ${texQ(sol.yieldPct, '\\%')}`
          : `\\text{yield} = \\frac{V_{\\text{casting}}}{V_{\\text{casting}} + V_{\\text{riser}} + V_{\\text{gating}}} = \\frac{${texNum(sol.Vcast)}}{${texNum(sol.Vcast)} + ${texNum(sol.Vriser)} + ${texNum(sol.Vgating)}} = ${texQ(sol.yieldPct, '\\%')}`),
      note: (p.Vgating ?? 0) > 0 || p.gateMode === 'poured' ? undefined : 'Gating volume = tapered sprue only (frustum); enter the full gating volume if it is given.',
    });
    outputs.push({ key: 'yield', label: 'Casting yield', symbol: '\\text{yield}', value: sol.yieldPct, unit: '%' });
    if (sol.Vriser < sol.Vfeed) {
      warnings.push({ level: 'warn', message: `The riser (${fmt(sol.Vriser / 1000, 4)} cm³) is smaller than the shrinkage it must feed (${fmt(sol.Vfeed / 1000, 4)} cm³).` });
    }
  }

  if (isGravity) {
    const g = 9.81;
    steps.push({
      title: '4. Velocity at the sprue base & flow rate',
      tex:
        `v_2 = c\\sqrt{2 g h_2} = ${texNum(p.cLoss)}\\sqrt{2\\times 9.81\\times ${texNum(p.h2 / 1000)}} = ${texQ(sol.vGate, 'm/s')}\\\\` +
        (p.gateMode === 'reynolds'
          ? `D_2 = \\frac{\\text{Re}\\,\\eta}{\\rho\\,v_2} = \\frac{${texNum(p.ReGate ?? 0)}\\times ${texNum(p.eta / 1000)}}{${texNum(p.density)}\\times ${texNum(sol.vGate)}} = ${texQ(sol.D2, 'mm')}, \\qquad Q = \\frac{\\pi D_2^2}{4}v_2 = ${texQ(sol.Q_cm3s, 'cm^3/s')}`
          : p.gateMode === 'poured'
          ? `Q = \\frac{V_{\\text{poured}}}{t_{\\text{pour}}} = \\frac{${texNum(sol.Vfill)}}{${texNum(p.tPour ?? 0)}} = ${texQ(sol.Q, 'mm^3/s')} \\implies A_2 = \\frac{Q}{v_2} = ${texQ(sol.A2, 'mm^2')}, \\; D_2 = ${texQ(sol.D2, 'mm')}`
          : p.gateMode === 'flow'
          ? `A_2 = \\frac{Q}{v_2} = \\frac{${texNum((p.Qtarget ?? 0) * 1e-6)}}{${texNum(sol.vGate)}} = ${texQ(sol.A2, 'mm^2')} \\implies D_2 = \\sqrt{\\frac{4A_2}{\\pi}} = ${texQ(sol.D2, 'mm')}`
          : `A_2 = \\frac{\\pi D_2^2}{4} = ${texQ(sol.A2, 'mm^2')}, \\qquad Q = A_2 v_2 = ${texQ(sol.Q * 1e-9, 'm^3/s')} = ${texQ(sol.Q_cm3s, 'cm^3/s')}`),
    });
    steps.push({
      title: '5. Tapered sprue (no aspiration), filling time & Reynolds number',
      tex:
        `\\frac{A_1}{A_2} = \\sqrt{\\frac{h_2}{h_1}} = \\sqrt{\\frac{${texNum(p.h2)}}{${texNum(p.h1)}}} = ${texNum(Math.sqrt(p.h2 / p.h1))} \\implies A_1 = ${texQ(sol.A1, 'mm^2')}, \\; D_1 = ${texQ(sol.D1, 'mm')}\\\\` +
        `t_{\\text{fill}} = \\frac{V}{Q} = \\frac{${texNum(sol.Vfill)}}{${texNum(sol.Q)}} = ${texQ(sol.tFill, 's')}\\\\` +
        `\\text{Re} = \\frac{v D \\rho}{\\eta} = \\frac{${texNum(sol.vGate)}\\times ${texNum(sol.D2 / 1000)}\\times ${texNum(p.density)}}{${texNum(p.eta / 1000)}} = ${texNum(sol.Re)} \\;(\\text{${sol.regime}})`,
      note: 'Re < 2000 laminar · 2000–20 000 mixed · > 20 000 turbulent.',
    });
    steps.push({
      title: 'If the sprue were straight (same base diameter): pressure at its top',
      tex: `p_{\\text{top}} - p_{\\text{atm}} = \\rho g h_1 - \\tfrac{1}{2}\\rho v_2^2 = ${texNum(p.density * g * (p.h1 / 1000))} - ${texNum(0.5 * p.density * sol.vGate ** 2)} = ${texQ(sol.pTopStraight / 1000, 'kPa')}`,
      note:
        sol.pTopStraight < 0
          ? 'Below atmospheric: air and mold gases are sucked into the stream (aspiration) → porosity and oxide inclusions. The taper A₁/A₂ = √(h₂/h₁) prevents it.'
          : 'Above atmospheric: no aspiration even for a straight sprue.',
    });
    outputs.push(
      { key: 'vGate', label: 'Velocity at sprue base', symbol: 'v_2', value: sol.vGate, unit: 'm/s', primary: true },
      { key: 'Q', label: 'Flow rate', symbol: 'Q', value: sol.Q_cm3s, unit: 'cm³/s', primary: true },
      { key: 'D2', label: 'Sprue base diameter', symbol: 'D_2', value: sol.D2, unit: 'mm' },
      { key: 'D1', label: 'Sprue top diameter (taper)', symbol: 'D_1', value: sol.D1, unit: 'mm' },
      { key: 'tFill', label: 'Mold filling time', symbol: 't_{\\text{fill}}', value: sol.tFill, unit: 's', primary: true },
      { key: 'Re', label: `Reynolds number (${sol.regime})`, symbol: '\\text{Re}', value: sol.Re },
    );
    if (p.gateMode === 'poured' && sol.Vfill < sol.Vcast) warnings.push({ level: 'warn', message: `The poured volume (${fmt(sol.Vfill / 1000, 4)} cm³) is smaller than the casting (${fmt(sol.Vcast / 1000, 4)} cm³): the mould is not filled (misrun).` });
    if (sol.Re > 20000) warnings.push({ level: 'warn', message: `Turbulent flow (Re = ${fmt(sol.Re, 3)} > 20 000): risk of mold erosion, dross and gas porosity — use a sprue well, a choke and enlarged runners.` });
    if (sol.tFill > 0.5 * sol.tsCast) warnings.push({ level: 'warn', message: `Filling takes ${fmt(sol.tFill, 3)} s — more than half of the solidification time of the casting (${fmt(sol.tsCast, 3)} s): risk of a misrun or cold shut.` });
  }

  if (p.castType === 'die_casting' || p.castType === 'hot_chamber' || p.castType === 'squeeze') {
    const F = (p.pDie ?? 0) * (p.AprojDie ?? 0);
    const Fm = F * (1 + (p.clampMargin ?? 0) / 100);
    const t = Fm / 9810;
    steps.push({
      title: p.castType === 'squeeze' ? '2. Squeeze press force & tonnage' : '2. Die clamping force & machine size',
      tex:
        `F = p\\,A_{\\text{proj}} = ${texQ(p.pDie ?? 0, 'MPa')}\\times ${texQ(p.AprojDie ?? 0, 'mm^2')} = ${texScaled(scaleForce(F))}\\\\` +
        `F_{\\text{req}} = (1 + ${texNum((p.clampMargin ?? 0) / 100)})F = ${texScaled(scaleForce(Fm))} = ${texQ(t, 't')} \\;(1\\,\\text{t} = 9.81\\,\\text{kN})`,
      note: p.castType === 'squeeze' ? 'High pressure applied during solidification eliminates shrinkage porosity.' : 'If the clamping force is too small the die halves separate and flash forms at the parting line.',
    });
    outputs.push(
      { key: 'Fcl', label: p.castType === 'squeeze' ? 'Squeeze force (with margin)' : 'Clamping force (with margin)', symbol: 'F_{\\text{clamp}}', value: scaleForce(Fm).value, unit: scaleForce(Fm).unit, primary: true },
      { key: 'ton', label: 'Machine size', symbol: 'F/g', value: t, unit: 't', primary: true },
    );
    if (p.castType === 'die_casting') {
      warnings.push({ level: 'info', message: 'Aluminum is die cast in cold-chamber machines; hot-chamber machines are for low-melting alloys (Zn, Sn, Pb).' });
    } else if (p.castType === 'hot_chamber') {
      warnings.push({ level: 'info', message: 'Hot-chamber die casting: submerged gooseneck & plunger operate rapidly for low-melting alloys (Zn, Sn, Pb, Mg).' });
    }
  }

  if (p.castType === 'vacuum') {
    const sFrac = clamp(p.shrinkage / 100, 0, 0.9);
    const Vpoured = sol.Vcast / (1 - sFrac); // mm³
    const tpour = (p.pourFrac ?? 0.1) * sol.tsCast;
    const Qmm3s = Vpoured / Math.max(1e-9, tpour);
    const Qm3s = Qmm3s * 1e-9;
    const etaPas = p.eta * 1e-3;
    const ReMax = p.ReTarget ?? 2000;
    // Re = rho * v_r * D_r / eta and Q = v_r * pi D_r^2 / 4 => D_r = 4 * rho * Q / (pi * eta * Re)
    const Dr_m = (4 * p.density * Qm3s) / (Math.PI * etaPas * ReMax);
    const Dr_mm = Dr_m * 1000;
    const vr = Qm3s / ((Math.PI * Dr_m * Dr_m) / 4);
    const Dp_m = (p.Dpour ?? 60) / 1000;
    const vp = Qm3s / ((Math.PI * Dp_m * Dp_m) / 4);
    const P1 = 0.5 * p.density * (vr * vr - vp * vp); // Pa (P2 = 0 vacuum, h1 = h2)
    steps.push({
      title: '2. Vacuum casting: required poured volume & pouring rate',
      tex:
        `V_{\\text{poured}} = \\frac{V_{\\text{cast}}}{1 - s} = \\frac{${texNum(sol.Vcast)}}{1 - ${texNum(sFrac)}} = ${texQ(Vpoured / 1000, 'cm^3')}\\\\` +
        `t_{\\text{pour}} = ${texNum(p.pourFrac ?? 0.1)}\\,t_s = ${texQ(tpour, 's')}, \\qquad Q = \\frac{V_{\\text{poured}}}{t_{\\text{pour}}} = ${texQ(Qmm3s / 1000, 'cm^3/s')}`,
    });
    steps.push({
      title: '3. Max laminar runner diameter, velocities & pouring-channel pressure',
      tex:
        `\\text{Re} = \\frac{\\rho v_r D_r}{\\eta} \\le ${texNum(ReMax)} \\implies D_{r,\\max} = \\frac{4\\rho Q}{\\pi\\eta\\,\\text{Re}} = ${texQ(Dr_mm, 'mm')}, \\qquad v_r = ${texQ(vr, 'm/s')}\\\\` +
        `v_p = \\frac{Q}{\\pi D_p^2/4} = ${texQ(vp, 'm/s')}, \\qquad P_1 = \\tfrac{1}{2}\\rho(v_r^2 - v_p^2) = ${texQ(P1 / 1000, 'kPa')}`,
      note: 'Bernoulli between pouring channel (1) and vacuum runner (2) at P₂ ≈ 0 and h₁ = h₂.',
    });
    outputs.push(
      { key: 'Vpour', label: 'Poured molten volume', symbol: 'V_{\\text{pour}}', value: Vpoured / 1000, unit: 'cm³' },
      { key: 'tFill', label: 'Mold filling time', symbol: 't_{\\text{pour}}', value: tpour, unit: 's', primary: true },
      { key: 'Q', label: 'Flow rate', symbol: 'Q', value: Qmm3s / 1000, unit: 'cm³/s', primary: true },
      { key: 'Drun', label: 'Max laminar runner Ø', symbol: 'D_r', value: Dr_mm, unit: 'mm', primary: true },
      { key: 'vRun', label: 'Runner velocity', symbol: 'v_r', value: vr, unit: 'm/s' },
      { key: 'vPour', label: 'Pouring-channel velocity', symbol: 'v_p', value: vp, unit: 'm/s' },
      { key: 'P1', label: 'Pouring-channel pressure', symbol: 'P_1', value: P1 / 1000, unit: 'kPa', primary: true },
    );
  }

  if (p.castType === 'slush') {
    const f = p.slushFrac;
    const tDwell = f * sol.tsCast;
    const skinFrac = Math.pow(f, 1 / p.nChv);
    const shell = slushShell(p, skinFrac);
    steps.push({
      title: '2. Slush casting: skin solidification before draining',
      tex:
        `t_{\\text{dwell}} = ${texNum(f)}\\,t_s = ${texQ(tDwell, 's')}, \\qquad \\frac{x}{R} \\approx \\left(\\frac{t}{t_s}\\right)^{1/n} = ${texQ(skinFrac * 100, '\\%')}` +
        (shell ? `\\\\s = \\frac{x}{R}\\cdot\\frac{\\text{smallest dimension}}{2} = ${texQ(shell.wall, 'mm')}, \\qquad \\frac{V_{\\text{shell}}}{V} = ${texQ(shell.share * 100, '\\%')}` : ''),
      note: 'Remaining molten core is poured out after dwell time, leaving a hollow thin-walled shell.',
    });
    outputs.push(
      { key: 'tDwell', label: 'Dwell time before draining', symbol: 't_{\\text{dwell}}', value: tDwell, unit: 's', primary: true },
      { key: 'skin', label: 'Relative solidified skin', symbol: 'x/R', value: skinFrac * 100, unit: '%', primary: true },
      ...(shell
        ? [
            { key: 'wall', label: 'Wall thickness of the hollow casting', symbol: 's', value: shell.wall, unit: 'mm', primary: true },
            { key: 'shellV', label: 'Approx. hollow shell fraction', symbol: 'V_{\\text{shell}}/V', value: shell.share * 100, unit: '%' },
          ]
        : []),
    );
  }

  if (p.castType === 'centrifugal') {
    const D = p.Dcast / 1000;
    const w = (2 * Math.PI * (p.Ncent ?? 0)) / 60;
    const GF = (w * w * (D / 2)) / 9.81;
    const Nreq = (30 / Math.PI) * Math.sqrt((2 * 9.81 * (p.GFtarget ?? 60)) / D);
    steps.push({
      title: '2. Centrifugal force (G-factor)',
      tex:
        `GF = \\frac{\\omega^2 R}{g} = \\frac{(2\\pi N/60)^2\\,(D/2)}{g} = ${texNum(GF)}\\\\` +
        `GF = ${texNum(p.GFtarget ?? 60)} \\implies N = \\frac{30}{\\pi}\\sqrt{\\frac{2 g\\,GF}{D}} = ${texQ(Nreq, 'rpm')}`,
      note: `Outer diameter D = ${fmt(D * 1000, 4)} mm (casting diameter). Textbook relation (Groover).`,
    });
    outputs.push(
      { key: 'GF', label: 'G-factor at the entered speed', symbol: 'GF', value: GF, primary: true },
      { key: 'Nreq', label: `Speed for GF = ${p.GFtarget}`, symbol: 'N_{\\text{req}}', value: Nreq, unit: 'rpm', primary: true },
    );
  }
  if (p.castType === 'centrifugal') {
    const tube = centrifugalTube(p);
    warnings.push({
      level: 'info',
      message: `True centrifugal casting makes tubes: treated as Ø${fmt(tube.D, 4)} × ${fmt(tube.L, 4)} mm with a ${fmt(tube.bore, 4)} mm bore${tube.assumedBore ? ' (assumed — enter the bore diameter)' : ''}; V/A uses the mould-side surfaces.`,
    });
  }
  if (!ctIs(v, 'sand', 'shell_investment', 'vacuum') && p.Cmold > 1) {
    warnings.push({ level: 'warn', message: `C = ${fmt(p.Cmold, 3)} s/mm² is a sand-mould value; metal moulds and dies extract heat much faster (C ≈ 0.1–0.5 s/mm²), so t_s is overestimated.` });
  }

  return { ok: true, outputs, steps, warnings };
}

function charts(v: Values, m: Material): ChartSpec[] {
  const p = readCasting(v, m);
  const res = compute(v, m);
  if (!res.ok) return [];
  const sol = solveCasting(p);
  const out: ChartSpec[] = [];
  if (gravity(v)) {
    const ys = linspace(p.h1, p.h2, 50);
    out.push({
      id: 'casting-sprue-taper',
      title: 'Tapered Sprue: Diameter vs. Depth (no aspiration)',
      xLabel: 'Depth below the metal surface h (mm)',
      yLabel: 'Sprue diameter D(h) (mm)',
      series: [{ label: 'D(h) = D₂ (h₂/h)^¼', points: ys.map((y) => [y, sol.D2 * Math.pow(p.h2 / y, 0.25)]) }],
      marker: [p.h2, sol.D2],
    });
  }
  const mMax = Math.max(sol.modCast, gravity(v) ? sol.modRiser : 0) * 1.4;
  const ms = linspace(0, mMax, 60);
  out.push({
    id: 'casting-chvorinov',
    title: "Chvorinov's Rule: Solidification Time vs. Modulus V/A",
    xLabel: 'Modulus V/A (mm)',
    yLabel: 'Solidification time t_s (s)',
    series: [{ label: 't_s = C (V/A)ⁿ', points: ms.map((x) => [x, p.Cmold * Math.pow(x, p.nChv)]) }],
    marker: [sol.modCast, sol.tsCast],
    markers: gravity(v) ? [[sol.modRiser, sol.tsRiser]] : undefined,
  });
  return out;
}

/** One timeline for the view and the live readouts. */
export function castTiming(p: CastingParams, sol: CastingSolution, progress: number, hasRiser: boolean) {
  const isPress = p.castType === 'die_casting' || p.castType === 'hot_chamber' || p.castType === 'squeeze';
  const slush = p.castType === 'slush';
  const fillShare = isPress ? 0.3 : p.castType === 'continuous' ? 0.2 : p.castType === 'vacuum' ? 0.35 : slush ? 0.25 : 0.42;
  // presses open and eject after solidification; slush casting is inverted after the dwell
  const solidEnd = isPress ? 0.75 : slush ? 0.7 : 1;
  const fillPhase = clamp(progress / fillShare, 0, 1);
  const solidPhase = clamp((progress - fillShare) / (solidEnd - fillShare), 0, 1);
  const ejectPhase = solidEnd < 1 ? clamp((progress - solidEnd) / (1 - solidEnd), 0, 1) : 0;
  const tMax = slush ? p.slushFrac * sol.tsCast : hasRiser ? Math.max(sol.tsCast, sol.tsRiser) : sol.tsCast;
  const tNow = solidPhase * tMax;
  const frac = (ts: number) => (solidPhase > 0 ? clamp(Math.pow(tNow / ts, 1 / p.nChv), 0, 1) : 0);
  // gravity: sprue, runner and gate fill first, then the cavity (bottom gating)
  const cavityRiseFrac = clamp((fillPhase - 0.14) / 0.86, 0, 1);
  return { fillShare, fillPhase, solidPhase, ejectPhase, tMax, tNow, castSolidFrac: frac(sol.tsCast), riserSolidFrac: frac(sol.tsRiser), frac, cavityRiseFrac };
}

/** Everything the drawings of one state need. */
function castCtx(values: Values, material: Material, result: ComputeResult, progress: number): CastCtx {
  const p = readCasting(values, material);
  const sol = solveCasting(p);
  const outs = new Map(result.outputs.map((o) => [o.key, o.value]));
  return { p, sol, tm: castTiming(p, sol, progress, gravity(values)), progress, out: (key) => outs.get(key) ?? NaN, tube: centrifugalTube(p), strand: strandSection(p) };
}

function CastingView({ values, material, progress, result }: ViewProps) {
  if (!result.ok) return <div className="view-empty">{tr('Set h₂ > h₁ to run the casting simulation.')}</div>;
  const c = castCtx(values, material, result, progress);
  const { p } = c;
  const d = castingDrawing(c);
  return (
    <div className="proc-view">
      <Sheet W={W} H={H} view={d.view} scale={d.scale} pal={material.palette} shapes={d.shapes} label={`${(p.castType ?? 'sand').replace('_', ' ')} casting${alloyed(values) ? ` of ${material.name}` : ''}: ${d.phase}`} />
      {d.stages && <StageStrip stages={d.stages} progress={progress} />}
      <Hud items={alloyed(values) ? [['Alloy', material.name], ...d.hud] : d.hud} />
    </div>
  );
}

export const castingModule: ProcessModule = {
  id: 'casting',
  name: 'Metal Casting (Gating, Filling, Solidification & Risers)',
  category: 'casting',
  chapter: 'Casting & Solidification',
  summary:
    'Gravity pouring with Bernoulli v = c√(2gh), continuity Q = A·v, sprue sizing from a required flow rate or a given choke diameter, ' +
    'tapered sprue A₁/A₂ = √(h₂/h₁) and the aspiration check for a straight sprue, filling time t = V/Q, Reynolds number and flow regime; ' +
    "Chvorinov's rule t_s = C(V/A)ⁿ for plates, cylinders, cubes, spheres, cored parts or any V and A; riser check and riser design " +
    '(side or top riser, required diameter for a time margin), shrinkage feeding, poured volume and casting yield; die-casting clamping force ' +
    'and centrifugal G-factor.',
  inputs,
  materialProps: (v) => (alloyed(v) ? ['density'] : []),
  defaultMaterial: 'al6061o',
  starts: {
    permanent_mold: { values: { Cmold: 0.4 } },
    die_casting: { values: { a: 140, b: 100, cDim: 5, AprojDie: 15400, Cmold: 0.3 } },
    hot_chamber: { values: { a: 120, b: 80, cDim: 5, AprojDie: 10560, Cmold: 0.3, pDie: 15 } },
    squeeze: { values: { Cmold: 0.3, pDie: 100, AprojDie: 20000 } },
    slush: { values: { shape: 'cylinder', Dcast: 60, cDim: 120, Cmold: 0.4 } },
    centrifugal: { values: { Dcast: 200, cDim: 300, holeD: 160, Cmold: 0.3 } },
    continuous: { values: { Cmold: 0.18 }, material: 'steel_lowc' },
  },
  compute,
  charts,
  frame: (v, m, progress) => castingFrame(castCtx(v, m, compute(v, m), progress)),
  solid: (v, m, progress, opts) => {
    const c = castCtx(v, m, compute(v, m), progress);
    return castingSolid(c, castingDrawing(c), opts.cutaway);
  },
  film: (v) => (ctIs(v, 'sand') ? 'sand' : undefined),
  warm: (v, m, progress) => void castingDrawing(castCtx(v, m, compute(v, m), progress)),
  practice: () => ({ skip: ['gateMode:reynolds'], silent: ['gateMode', 'Cfrom:given', 'shape:custom'] }),
  View: CastingView,
};
