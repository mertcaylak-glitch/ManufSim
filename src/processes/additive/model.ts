/**
 * Inputs and formulas of the additive module. The drawings and the charts read the solved values from here.
 *
 * The part is the same for every process: volume V and height H, so the mean section is a × a with a = √(V/H). That makes
 * the build times comparable. Relations: layer time A/(v h) + t_layer (Groover), working curve C_d = D_p ln(E/E_c) and the
 * exposure of a scanned Gaussian beam (Jacobs), energy density P/(v h Δz), mass balances for binder, droplets, powder, sheets.
 */
import type { ChartSpec, ComputeResult, InputField, NumberField, OutputValue, Step, Values, Warning } from '../../core/types';
import { fmt, texNum, texQ } from '../../core/format';
import { linspace } from '../../core/numeric';
import { num, str } from '../../core/values';

export type AmMode = 'fff' | 'sla' | 'dlp' | 'mjet' | 'sls' | 'lpbf' | 'ebm' | 'binder' | 'ded' | 'lom';
export const AM_MODES: AmMode[] = ['fff', 'sla', 'dlp', 'mjet', 'sls', 'lpbf', 'ebm', 'binder', 'ded', 'lom'];
export type BedMode = 'sls' | 'lpbf' | 'ebm';
export const isBed = (m: AmMode): m is BedMode => m === 'sls' || m === 'lpbf' || m === 'ebm';

export const modeOf = (v: Values): AmMode => {
  const m = str(v, 'mode') as AmMode;
  return AM_MODES.includes(m) ? m : 'fff';
};

// ───────────────────────────── inputs ─────────────────────────────

type Num = Omit<NumberField, 'kind' | 'showIf' | 'group'>;
/** Fields that belong to some of the processes only. */
const only = (modes: AmMode[], group: string, fields: Num[]): InputField[] => fields.map((f) => ({ ...f, kind: 'number', group, showIf: (v) => modes.includes(modeOf(v)) }));

const LAYERS = 'Layers and time';
const SCAN = 'Scanning';
const ENERGY = 'Beam and energy';
const RESIN = 'Photopolymer';

const layer = (key: string, def: number, min = 0.01, max = 2): Num => ({ key, label: 'Layer thickness', symbol: '\\Delta z', unit: 'mm', min, max, default: def });
const change = (key: string, def: number, label = 'Time per layer for lowering and recoating', max = 600): Num => ({ key, label, symbol: 't_{\\text{layer}}', unit: 's', min: 0, max, default: def });
const hatch = (key: string, def: number): Num => ({ key, label: 'Hatch spacing', symbol: 'h', unit: 'mm', min: 0.01, max: 5, default: def });
const speed = (key: string, def: number, label = 'Scan speed', max = 50000): Num => ({ key, label, symbol: 'v_s', unit: 'mm/s', min: 1, max, default: def });

export const inputs: InputField[] = [
  {
    key: 'mode',
    label: 'Additive process',
    group: 'Process Selection',
    kind: 'select',
    default: 'fff',
    options: [
      { value: 'fff', label: 'Fused Filament Fabrication — FFF / FDM (polymer extrusion gantry)' },
      { value: 'sla', label: 'Stereolithography — SLA (laser on a vat of photopolymer)' },
      { value: 'dlp', label: 'Mask-projection vat photopolymerization — DLP / LCD' },
      { value: 'mjet', label: 'Material jetting — PolyJet / MultiJet (droplets cured by UV)' },
      { value: 'sls', label: 'Selective Laser Sintering — SLS (polymer powder bed)' },
      { value: 'lpbf', label: 'Laser Powder Bed Fusion of metals — LPBF (SLM / DMLS)' },
      { value: 'ebm', label: 'Electron-Beam Melting — EBM (metal powder bed in vacuum)' },
      { value: 'binder', label: 'Binder jetting — 3DP (powder glued by printed binder, then sintered)' },
      { value: 'ded', label: 'Directed Energy Deposition — DED / LENS (powder blown into a melt pool)' },
      { value: 'lom', label: 'Sheet lamination — LOM (Laminated Object Manufacturing)' },
    ],
  },
  { key: 'Vpart', label: 'Part solid volume', symbol: 'V_{\\text{part}}', unit: 'cm³', group: 'Part', kind: 'number', min: 0.5, max: 50000, default: 45 },
  { key: 'Hpart', label: 'Part build height (Z)', symbol: 'H', unit: 'mm', group: 'Part', kind: 'number', min: 1, max: 1000, default: 60 },
  ...only(['fff'], 'Build Parameters', [
    { key: 'dz', label: 'Layer slice thickness', symbol: '\\Delta z', unit: 'mm', min: 0.01, max: 2, default: 0.2 },
    { key: 'hHatch', label: 'Hatch spacing / road width', symbol: 'h', unit: 'mm', min: 0.02, max: 5, default: 0.4 },
    { key: 'tLayer', label: 'Time per layer change', symbol: 't_{\\text{layer}}', unit: 's', min: 0, max: 120, default: 2, help: 'Z step and travel, about 0.5–2 s.' },
    { key: 'vScan', label: 'Printhead speed', symbol: 'v_s', unit: 'mm/s', min: 1, max: 5000, default: 80 },
  ]),
  // vat photopolymerization
  ...only(['sla'], LAYERS, [layer('dzSla', 0.1, 0.01, 1), change('tSla', 10, 'Time per layer for dipping and levelling')]),
  ...only(['dlp'], LAYERS, [layer('dzDlp', 0.05, 0.01, 1), change('tDlp', 4, 'Time per layer for peeling and refilling')]),
  ...only(['sla'], ENERGY, [
    { key: 'PSla', label: 'Laser power', symbol: 'P_L', unit: 'mW', min: 1, max: 5000, default: 100 },
    { key: 'W0', label: 'Beam radius (1/e²)', symbol: 'W_0', unit: 'mm', min: 0.02, max: 1, default: 0.125 },
  ]),
  ...only(['sla'], SCAN, [speed('vSla', 2000), hatch('hSla', 0.15)]),
  ...only(['dlp'], ENERGY, [
    { key: 'Irr', label: 'Light intensity at the film', symbol: 'I', unit: 'mW/cm²', min: 0.1, max: 200, default: 5 },
    { key: 'CdT', label: 'Required cure depth', symbol: 'C_d', unit: 'mm', min: 0.01, max: 2, default: 0.1, help: 'Larger than the layer, so that the layers bond.' },
  ]),
  ...only(['sla', 'dlp'], RESIN, [
    { key: 'Dp', label: 'Penetration depth of the light', symbol: 'D_p', unit: 'mm', min: 0.01, max: 2, default: 0.14 },
    { key: 'Ec', label: 'Critical exposure (gel point)', symbol: 'E_c', unit: 'mJ/cm²', min: 0.5, max: 200, default: 10 },
  ]),
  // material jetting
  ...only(['mjet'], LAYERS, [layer('dzJet', 0.03, 0.005, 0.5), change('tJet', 2, 'Time per layer for the Z step and turning')]),
  ...only(['mjet'], 'Print head', [
    { key: 'nNoz', label: 'Number of nozzles', symbol: 'n', unit: '', min: 1, max: 20000, step: 1, default: 192 },
    { key: 'fDrop', label: 'Droplets per second and nozzle', symbol: 'f', unit: 'kHz', min: 0.1, max: 200, default: 20 },
    { key: 'Vdrop', label: 'Droplet volume', symbol: 'V_d', unit: 'pL', min: 0.5, max: 500, default: 30 },
    { key: 'uJet', label: 'Share of possible droplets that land in the part', symbol: 'u', unit: '%', min: 1, max: 100, default: 10, help: 'Nozzles beside the part and head turns do not count.' },
  ]),
  // powder bed fusion
  ...only(['sls'], LAYERS, [layer('dzSls', 0.1, 0.02, 1), change('tSls', 15), { key: 'tHeat', label: 'Warm-up and cool-down of the powder cake', symbol: 't_{\\text{heat}}', unit: 'min', min: 0, max: 5000, default: 300 }]),
  ...only(['lpbf'], LAYERS, [layer('dzBed', 0.04, 0.01, 1), change('tRecoat', 10)]),
  ...only(['ebm'], LAYERS, [layer('dzEbm', 0.05, 0.02, 1), change('tEbm', 15, 'Time per layer for raking and preheating')]),
  ...only(['sls'], ENERGY, [{ key: 'PSls', label: 'Laser power', symbol: 'P', unit: 'W', min: 1, max: 500, default: 30 }]),
  ...only(['lpbf'], ENERGY, [{ key: 'PBed', label: 'Laser power', symbol: 'P', unit: 'W', min: 10, max: 5000, default: 250 }]),
  ...only(['ebm'], ENERGY, [
    { key: 'UEbm', label: 'Accelerating voltage', symbol: 'U', unit: 'kV', min: 10, max: 200, default: 60 },
    { key: 'IEbm', label: 'Beam current', symbol: 'I', unit: 'mA', min: 0.5, max: 100, default: 15 },
  ]),
  ...only(['sls'], SCAN, [speed('vSls', 5000), hatch('hSls', 0.2)]),
  ...only(['lpbf'], SCAN, [speed('vBed', 1000), hatch('hBed', 0.1)]),
  ...only(['ebm'], SCAN, [speed('vEbm', 4000), hatch('hEbm', 0.1)]),
  // binder jetting
  ...only(['binder'], LAYERS, [layer('dzBin', 0.1, 0.02, 1), change('tBin', 30, 'Time per layer for spreading, printing and drying')]),
  ...only(['binder'], 'Powder, binder and sintering', [
    { key: 'phiG', label: 'Relative density of the powder bed', symbol: '\\varphi_g', unit: '%', min: 20, max: 80, default: 55 },
    { key: 'satB', label: 'Pores filled with binder (saturation)', symbol: 'S', unit: '%', min: 10, max: 150, default: 60 },
    { key: 'phiS', label: 'Relative density after sintering', symbol: '\\varphi_s', unit: '%', min: 40, max: 100, default: 98 },
  ]),
  // directed energy deposition
  ...only(['ded'], 'Powder feed', [
    { key: 'mdot', label: 'Powder feed rate', symbol: '\\dot{m}', unit: 'g/min', min: 0.1, max: 500, default: 8 },
    { key: 'etaP', label: 'Share of the powder caught by the melt pool', symbol: '\\eta', unit: '%', min: 5, max: 100, default: 60 },
    { key: 'rhoP', label: 'Density of the metal', symbol: '\\rho', unit: 'g/cm³', min: 1, max: 20, default: 4.43 },
  ]),
  ...only(['ded'], 'Bead', [
    { key: 'vDed', label: 'Travel speed', symbol: 'v', unit: 'mm/s', min: 0.5, max: 200, default: 10 },
    { key: 'wDed', label: 'Distance between the beads', symbol: 'w', unit: 'mm', min: 0.2, max: 20, default: 2 },
    { key: 'PDed', label: 'Laser power', symbol: 'P', unit: 'W', min: 50, max: 20000, default: 1000 },
    change('tDed', 5, 'Time per layer for the Z step and turning'),
  ]),
  // sheet lamination
  ...only(['lom'], LAYERS, [layer('dzLom', 0.1, 0.02, 2), change('tLom', 15, 'Time per layer for feeding and rolling')]),
  ...only(['lom'], 'Sheet and cutting', [
    { key: 'Bsheet', label: 'Side of the square cut from the sheet', symbol: 'B', unit: 'mm', min: 5, max: 2000, default: 60 },
    { key: 'pCube', label: 'Side of the waste cubes', symbol: 'c', unit: 'mm', min: 1, max: 200, default: 8 },
    { key: 'vCut', label: 'Cutting speed', symbol: 'v_c', unit: 'mm/s', min: 1, max: 5000, default: 300 },
  ]),
];

// ───────────────────────────── solved values ─────────────────────────────

/** What all processes have in common: layers, mean section and build time. */
export interface AmBuild {
  mode: AmMode;
  /** mm³, mm, mm² and mm of the finished part (binder jetting: of the green part). */
  V: number;
  H: number;
  A: number;
  a: number;
  /** Layer thickness mm, number of layers, the layer shown in the drawing. */
  dz: number;
  N: number;
  n: number;
  /** Fixed time per layer and time for depositing or exposing a mean layer, s. */
  tL: number;
  tScan: number;
  /** Build time, min. */
  t: number;
  /** Processes that scan: speed and line distance. */
  vs: number;
  h: number;
  /** Volume rate while material is added, mm³/s. */
  Vdot: number;
}

function build(mode: AmMode, V: number, H: number, dz: number, tL: number, layerScan: (A: number) => number, extra: { vs?: number; h?: number; Vdot?: number } = {}): AmBuild {
  const N = Math.max(1, Math.ceil(H / dz - 1e-9));
  const A = V / H;
  const tScan = layerScan(A);
  // scanning: the volume at V̇ (not whole layers, the last one may be thinner)
  const tAdd = extra.Vdot ? V / extra.Vdot : N * tScan;
  return { mode, V, H, A, a: Math.sqrt(A), dz, N, n: Math.max(1, Math.ceil(N / 2)), tL, tScan, t: (tAdd + N * tL) / 60, vs: extra.vs ?? 0, h: extra.h ?? 0, Vdot: extra.Vdot ?? 0 };
}

/** FFF and the powder beds: V̇ = v_s h Δz. */
export function scanBuild(v: Values): AmBuild {
  const mode = modeOf(v);
  const [dz, h, vs, tL] = mode === 'sls' ? ['dzSls', 'hSls', 'vSls', 'tSls'].map((k) => num(v, k)) : mode === 'lpbf' ? ['dzBed', 'hBed', 'vBed', 'tRecoat'].map((k) => num(v, k)) : mode === 'ebm' ? ['dzEbm', 'hEbm', 'vEbm', 'tEbm'].map((k) => num(v, k)) : ['dz', 'hHatch', 'vScan', 'tLayer'].map((k) => num(v, k));
  return build(mode, num(v, 'Vpart') * 1000, num(v, 'Hpart'), dz, tL, (A) => A / (vs * h), { vs, h, Vdot: vs * h * dz });
}

/** Beam power, W. */
export const beamPower = (v: Values): number => {
  const mode = modeOf(v);
  return mode === 'ebm' ? num(v, 'UEbm') * num(v, 'IEbm') : num(v, mode === 'sls' ? 'PSls' : 'PBed');
};

/** Cured depth (mm) at the distance y from the middle of a line scanned with a Gaussian beam: a parabola. */
export const cureProfile = (c: { Cd: number; Dp: number; W0: number }, y: number) => c.Cd - (2 * c.Dp * y * y) / (c.W0 * c.W0);

export interface SlaValues extends AmBuild { P: number; W0: number; Dp: number; Ec: number; Emax: number; Cd: number; Lw: number }
export function slaValues(v: Values): SlaValues {
  const [P, W0, Dp, Ec, vs, h, dz] = ['PSla', 'W0', 'Dp', 'Ec', 'vSla', 'hSla', 'dzSla'].map((k) => num(v, k));
  // mW / (mm · mm/s) = mJ/mm² = 100 mJ/cm²
  const Emax = (Math.sqrt(2 / Math.PI) * P * 100) / (W0 * vs);
  const Cd = Dp * Math.log(Emax / Ec);
  const Lw = Cd > 0 ? 2 * W0 * Math.sqrt(Cd / (2 * Dp)) : 0;
  return { ...build('sla', num(v, 'Vpart') * 1000, num(v, 'Hpart'), dz, num(v, 'tSla'), (A) => A / (vs * h), { vs, h, Vdot: vs * h * dz }), P, W0, Dp, Ec, Emax, Cd, Lw };
}

export interface DlpValues extends AmBuild { I: number; Dp: number; Ec: number; Cd: number; E0: number; tExp: number }
export function dlpValues(v: Values): DlpValues {
  const [I, Dp, Ec, Cd, dz] = ['Irr', 'Dp', 'Ec', 'CdT', 'dzDlp'].map((k) => num(v, k));
  const E0 = Ec * Math.exp(Cd / Dp);
  const tExp = E0 / I;
  const b = build('dlp', num(v, 'Vpart') * 1000, num(v, 'Hpart'), dz, num(v, 'tDlp'), () => tExp);
  // every layer takes the full exposure, the last one too
  return { ...b, Vdot: (b.A * dz) / tExp, I, Dp, Ec, Cd, E0, tExp };
}

export interface JetValues extends AmBuild { nz: number; f: number; Vd: number; u: number; d: number; drops: number }
export function jetValues(v: Values): JetValues {
  const [nz, f, Vd, u, dz] = ['nNoz', 'fDrop', 'Vdrop', 'uJet', 'dzJet'].map((k) => num(v, k));
  // 1 pL = 10⁻⁶ mm³
  const Vdot = nz * f * 1000 * Vd * 1e-6 * (u / 100);
  const b = build('mjet', num(v, 'Vpart') * 1000, num(v, 'Hpart'), dz, num(v, 'tJet'), (A) => (A * dz) / Vdot, { Vdot });
  return { ...b, nz, f, Vd, u: u / 100, d: Math.cbrt((6 * Vd * 1e-6) / Math.PI), drops: (b.A * dz) / (Vd * 1e-6) };
}

export interface BinderValues extends AmBuild { phiG: number; phiS: number; S: number; s: number; Vg: number; Hg: number; ag: number; Vb: number; H0: number; a0: number }
export function binderValues(v: Values): BinderValues {
  const [phiG, phiS, S] = ['phiG', 'phiS', 'satB'].map((k) => num(v, k) / 100);
  const V = num(v, 'Vpart') * 1000;
  const H = num(v, 'Hpart');
  // the mass of powder does not change while it sinters: φ_g V_g = φ_s V
  const f = Math.cbrt(phiS / phiG);
  const Vg = (V * phiS) / phiG;
  const Hg = H * f;
  const b = build('binder', Vg, Hg, num(v, 'dzBin'), num(v, 'tBin'), () => 0);
  return { ...b, Vdot: (b.A * b.dz) / Math.max(1e-9, b.tL), phiG, phiS, S, s: 1 - 1 / f, Vg, Hg, ag: b.a, Vb: S * (1 - phiG) * Vg, H0: H, a0: Math.sqrt(V / H) };
}

export interface DedValues extends AmBuild { mdot: number; eta: number; rho: number; w: number; P: number; mPart: number; mFed: number }
export function dedValues(v: Values): DedValues {
  const [mdot, etaP, rho, vs, w, P, tL] = ['mdot', 'etaP', 'rhoP', 'vDed', 'wDed', 'PDed', 'tDed'].map((k) => num(v, k));
  const eta = etaP / 100;
  const Vdot = ((eta * mdot) / rho) * (1000 / 60);
  const dz = Vdot / (vs * w);
  const V = num(v, 'Vpart') * 1000;
  const b = build('ded', V, num(v, 'Hpart'), dz, tL, (A) => A / (vs * w), { vs, h: w, Vdot });
  const mPart = (V / 1000) * rho;
  return { ...b, mdot, eta, rho, w, P, mPart, mFed: mPart / eta };
}

export interface LomValues extends AmBuild { B: number; c: number; vc: number; Lpart: number; Lframe: number; Lwaste: number; tCut: number; use: number }
export function lomValues(v: Values): LomValues {
  const [B, c, vc, dz] = ['Bsheet', 'pCube', 'vCut', 'dzLom'].map((k) => num(v, k));
  const V = num(v, 'Vpart') * 1000;
  const H = num(v, 'Hpart');
  const A = V / H;
  const Lpart = 4 * Math.sqrt(A);
  const Lframe = 4 * B;
  // a grid of squares with side c has 2/c mm of cut per mm²
  const Lwaste = (2 * Math.max(0, B * B - A)) / c;
  const tCut = (Lpart + Lframe + Lwaste) / vc;
  const b = build('lom', V, H, dz, num(v, 'tLom'), () => tCut);
  return { ...b, vs: vc, Vdot: (A * dz) / tCut, B, c, vc, Lpart, Lframe, Lwaste, tCut, use: V / (B * B * b.N * dz) };
}

export type AmSolved = AmBuild | SlaValues | DlpValues | JetValues | BinderValues | DedValues | LomValues;
export function solve(v: Values): AmSolved {
  switch (modeOf(v)) {
    case 'sla': return slaValues(v);
    case 'dlp': return dlpValues(v);
    case 'mjet': return jetValues(v);
    case 'binder': return binderValues(v);
    case 'ded': return dedValues(v);
    case 'lom': return lomValues(v);
    default: return scanBuild(v);
  }
}

// ───────────────────────────── results and worked steps ─────────────────────────────

const out = (key: string, label: string, symbol: string, value: number, unit: string, primary = true): OutputValue => ({ key, label, symbol, value, unit, primary });
const layersOut = (b: AmBuild) => out('N', 'Number of layers', 'N_L', b.N, '');
const timeOut = (b: AmBuild) => out('t', 'Estimated total print time', 't_{\\text{build}}', b.t, 'min');
const rateOut = (b: AmBuild, primary = true) => out('Vdot', 'Volumetric build rate', '\\dot{V}', b.Vdot * 3.6, 'cm³/h', primary);

const texLayers = (b: AmBuild, H = 'H') => `N_{\\text{layers}} = \\left\\lceil\\frac{${H}}{\\Delta z}\\right\\rceil = \\left\\lceil\\frac{${texNum(b.H)}}{${texNum(b.dz)}}\\right\\rceil = ${texNum(b.N)}`;
/** Time from the volume rate and the layer changes. */
const texTime = (b: AmBuild, plus = '', plusNum = '', t = b.t) =>
  `t_{\\text{build}} = \\frac{V_{\\text{part}}}{\\dot{V}} + N_{\\text{layers}}\\,t_{\\text{layer}}${plus} = \\frac{${texNum(b.V)}}{${texNum(b.Vdot)}} + ${texNum(b.N)}\\times ${texNum(b.tL)}${plusNum} = ${texQ(t, 'min')}`;
const texSection = (b: AmBuild) => `A = \\frac{V_{\\text{part}}}{H} = \\frac{${texNum(b.V)}}{${texNum(b.H)}} = ${texQ(b.A, 'mm^2')}`;

const TEXTBOOK: Warning = { level: 'info', message: 'Textbook layer-slicing build-time estimate (Groover / Kalpakjian Ch. 13).' };
const KNOWN: Warning = { level: 'info', message: 'Formulas from published sources; a simplified estimate.' };
const fail = (message: string): ComputeResult => ({ ok: false, outputs: [], steps: [], warnings: [{ level: 'error', message }] });

function fff(b: AmBuild): ComputeResult {
  return {
    ok: true,
    outputs: [layersOut(b), rateOut(b), timeOut(b)],
    steps: [
      { title: '1. Layer slicing & volumetric deposition / scan rate', tex: `${texLayers(b)}\\\\\\dot{V} = v_s h \\Delta z = ${texNum(b.vs)}\\times ${texNum(b.h)}\\times ${texNum(b.dz)} = ${texQ(b.Vdot, 'mm^3/s')} = ${texQ(b.Vdot * 3.6, 'cm^3/h')}` },
      { title: '2. Total build time (scanning/deposition + interlayer recoating)', tex: texTime(b) },
    ],
    warnings: [TEXTBOOK],
  };
}

function bed(b: AmBuild, v: Values): ComputeResult {
  const P = beamPower(v);
  const Ev = P / b.Vdot;
  const heat = b.mode === 'sls' ? num(v, 'tHeat') : 0;
  const t = b.t + heat;
  const steps: Step[] = [
    { title: '1. Layer slicing & volumetric deposition / scan rate', tex: `${texLayers(b)}\\\\\\dot{V} = v_s h \\Delta z = ${texNum(b.vs)}\\times ${texNum(b.h)}\\times ${texNum(b.dz)} = ${texQ(b.Vdot, 'mm^3/s')} = ${texQ(b.Vdot * 3.6, 'cm^3/h')}` },
    {
      title: '2. Energy per volume of the melted layer',
      tex: `${b.mode === 'ebm' ? `P = U I = ${texNum(num(v, 'UEbm'))}\\times ${texNum(num(v, 'IEbm'))} = ${texQ(P, 'W')}\\\\` : ''}E_v = \\frac{P}{v_s h \\Delta z} = \\frac{${texNum(P)}}{${texNum(b.Vdot)}} = ${texQ(Ev, 'J/mm^3')}`,
      note: 'Too little energy leaves pores between the tracks, too much makes the melt pool boil and trap gas.',
    },
    { title: '3. Total build time (scanning/deposition + interlayer recoating)', tex: texTime(b, heat ? ' + t_{\\text{heat}}' : '', heat ? ` + ${texNum(heat * 60)}` : '', t) },
  ];
  const warnings: Warning[] = [TEXTBOOK];
  if (b.mode === 'lpbf' && Ev < 40) warnings.push({ level: 'warn', message: `E_v = ${fmt(Ev, 3)} J/mm³ is low for metals (often 50–100 J/mm³): pores from lack of fusion are likely.` });
  if (b.mode === 'lpbf' && Ev > 150) warnings.push({ level: 'warn', message: `E_v = ${fmt(Ev, 3)} J/mm³ is high for metals (often 50–100 J/mm³): keyhole pores and spatter are likely.` });
  return {
    ok: true,
    outputs: [layersOut(b), rateOut(b), out('Ev', 'Energy density', 'E_v', Ev, 'J/mm³'), ...(b.mode === 'ebm' ? [out('P', 'Beam power', 'P', P, 'W', false)] : []), out('t', 'Estimated total print time', 't_{\\text{build}}', t, 'min')],
    steps,
    warnings,
  };
}

function sla(b: SlaValues): ComputeResult {
  if (b.Cd <= 0) return fail(`The exposure ${fmt(b.Emax, 3)} mJ/cm² does not reach the critical exposure E_c = ${fmt(b.Ec, 3)} mJ/cm²: the resin stays liquid. Scan more slowly or use more laser power.`);
  const warnings: Warning[] = [KNOWN];
  if (b.Cd < b.dz) warnings.push({ level: 'warn', message: `Cure depth ${fmt(b.Cd, 3)} mm is smaller than the layer ${fmt(b.dz, 3)} mm: the layers do not bond.` });
  if (b.h > b.Lw) warnings.push({ level: 'warn', message: `Hatch spacing ${fmt(b.h, 3)} mm is wider than the cured line ${fmt(b.Lw, 3)} mm: liquid resin stays between the lines.` });
  return {
    ok: true,
    outputs: [
      out('Emax', 'Exposure in the middle of the line', 'E_{\\max}', b.Emax, 'mJ/cm²'),
      out('Cd', 'Cure depth', 'C_d', b.Cd, 'mm'),
      out('Lw', 'Width of the cured line', 'L_w', b.Lw, 'mm'),
      timeOut(b),
      { ...layersOut(b), primary: false },
      out('over', 'Overcure into the layer below', 'C_d - \\Delta z', b.Cd - b.dz, 'mm', false),
      rateOut(b, false),
    ],
    steps: [
      { title: '1. Exposure in the middle of a scanned line (Gaussian beam)', tex: `E_{\\max} = \\sqrt{\\frac{2}{\\pi}}\\,\\frac{P_L}{W_0 v_s} = 0.798\\times\\frac{${texNum(b.P)}}{${texNum(b.W0)}\\times ${texNum(b.vs)}}\\times 100 = ${texQ(b.Emax, 'mJ/cm^2')}`, note: 'The factor 100 changes mJ/mm² into mJ/cm².' },
      { title: '2. Cure depth from the working curve of the resin', tex: `C_d = D_p \\ln\\frac{E_{\\max}}{E_c} = ${texNum(b.Dp)}\\,\\ln\\frac{${texNum(b.Emax)}}{${texNum(b.Ec)}} = ${texQ(b.Cd, 'mm')}`, note: 'It must be larger than the layer thickness, so that each layer grows into the one below.' },
      { title: '3. Width of the cured line', tex: `L_w = 2W_0\\sqrt{\\frac{C_d}{2D_p}} = 2\\times ${texNum(b.W0)}\\sqrt{\\frac{${texNum(b.Cd)}}{2\\times ${texNum(b.Dp)}}} = ${texQ(b.Lw, 'mm')}` },
      { title: '4. Build time', tex: `${texLayers(b)}\\\\\\dot{V} = v_s h \\Delta z = ${texNum(b.vs)}\\times ${texNum(b.h)}\\times ${texNum(b.dz)} = ${texQ(b.Vdot, 'mm^3/s')}\\\\${texTime(b)}` },
    ],
    warnings,
  };
}

function dlp(b: DlpValues): ComputeResult {
  const warnings: Warning[] = [KNOWN];
  if (b.Cd < b.dz) warnings.push({ level: 'warn', message: `Cure depth ${fmt(b.Cd, 3)} mm is smaller than the layer ${fmt(b.dz, 3)} mm: the layers do not bond.` });
  return {
    ok: true,
    outputs: [
      out('E0', 'Exposure needed at the film', 'E_0', b.E0, 'mJ/cm²'),
      out('tExp', 'Exposure time of a layer', 't_{\\exp}', b.tExp, 's'),
      layersOut(b),
      timeOut(b),
    ],
    steps: [
      { title: '1. Exposure for the required cure depth (working curve)', tex: `E_0 = E_c\\,e^{C_d/D_p} = ${texNum(b.Ec)}\\,e^{${texNum(b.Cd)}/${texNum(b.Dp)}} = ${texQ(b.E0, 'mJ/cm^2')}` },
      { title: '2. Exposure time of a layer', tex: `t_{\\exp} = \\frac{E_0}{I} = \\frac{${texNum(b.E0)}}{${texNum(b.I)}} = ${texQ(b.tExp, 's')}`, note: 'The whole layer is exposed at once: the area of the part does not matter.' },
      { title: '3. Build time', tex: `${texLayers(b)}\\\\t_{\\text{build}} = N_{\\text{layers}}\\,(t_{\\exp} + t_{\\text{layer}}) = ${texNum(b.N)}\\,(${texNum(b.tExp)} + ${texNum(b.tL)}) = ${texQ(b.t, 'min')}` },
    ],
    warnings,
  };
}

function mjet(b: JetValues): ComputeResult {
  return {
    ok: true,
    outputs: [rateOut(b), out('d', 'Droplet diameter', 'd', b.d * 1000, 'µm'), layersOut(b), timeOut(b), out('drops', 'Droplets in a layer', 'n_d', b.drops, '', false)],
    steps: [
      { title: '1. Droplet diameter', tex: `d = \\sqrt[3]{\\frac{6V_d}{\\pi}} = \\sqrt[3]{\\frac{6\\times ${texNum(b.Vd)}\\times 10^{-6}}{\\pi}} = ${texQ(b.d, 'mm')}`, note: '1 pL = 10⁻⁶ mm³' },
      { title: '2. Volume printed per second', tex: `\\dot{V} = n f V_d\\,u = ${texNum(b.nz)}\\times ${texNum(b.f * 1000)}\\times ${texNum(b.Vd)}\\times 10^{-6}\\times ${texNum(b.u)} = ${texQ(b.Vdot, 'mm^3/s')} = ${texQ(b.Vdot * 3.6, 'cm^3/h')}` },
      { title: '3. Build time', tex: `${texLayers(b)}\\\\${texTime(b)}` },
    ],
    warnings: [KNOWN],
  };
}

function binder(b: BinderValues): ComputeResult {
  if (b.phiS <= b.phiG) return fail('The density after sintering must be larger than the density of the powder bed.');
  const warnings: Warning[] = [KNOWN];
  if (b.S > 1) warnings.push({ level: 'warn', message: 'More than 100 % saturation: the binder does not fit into the pores and spreads beyond the outline.' });
  const f = 1 / (1 - b.s);
  return {
    ok: true,
    outputs: [
      out('s', 'Linear shrinkage in the furnace', 's', b.s * 100, '%'),
      out('Hg', 'Height of the green part', 'H_g', b.Hg, 'mm'),
      out('Vb', 'Volume of binder', 'V_b', b.Vb / 1000, 'cm³'),
      layersOut(b),
      timeOut(b),
      out('ag', 'Side of the green part (square section)', 'a_g', b.ag, 'mm', false),
      out('Vg', 'Volume of the green part', 'V_g', b.Vg / 1000, 'cm³', false),
    ],
    steps: [
      { title: '1. Shrinkage from the mass balance φ_g V_g = φ_s V', tex: `s = 1 - \\sqrt[3]{\\frac{\\varphi_g}{\\varphi_s}} = 1 - \\sqrt[3]{\\frac{${texNum(b.phiG)}}{${texNum(b.phiS)}}} = ${texNum(b.s)} = ${texQ(b.s * 100, '%')}`, note: 'The powder keeps its mass. The shrinkage is taken as equal in all directions.' },
      { title: '2. Size of the green part', tex: `H_g = \\frac{H}{1-s} = ${texNum(b.H0)}\\times ${texNum(f)} = ${texQ(b.Hg, 'mm')}\\\\V_g = V_{\\text{part}}\\,\\frac{\\varphi_s}{\\varphi_g} = ${texQ(b.Vg / 1000, 'cm^3')}` },
      { title: '3. Binder for the pores', tex: `V_b = S\\,(1-\\varphi_g)\\,V_g = ${texNum(b.S)}\\,(1-${texNum(b.phiG)})\\times ${texNum(b.Vg / 1000)} = ${texQ(b.Vb / 1000, 'cm^3')}` },
      { title: '4. Printing time', tex: `${texLayers(b, 'H_g')}\\\\t_{\\text{build}} = N_{\\text{layers}}\\,t_{\\text{layer}} = ${texNum(b.N)}\\times ${texNum(b.tL)} = ${texQ(b.t, 'min')}`, note: 'Curing, debinding and sintering come on top.' },
    ],
    warnings,
  };
}

function ded(b: DedValues): ComputeResult {
  const warnings: Warning[] = [KNOWN];
  if (b.dz > b.w) warnings.push({ level: 'warn', message: `Bead height ${fmt(b.dz, 3)} mm is larger than the bead distance ${fmt(b.w, 3)} mm: such steep beads leave gaps. Move faster or feed less powder.` });
  return {
    ok: true,
    outputs: [
      rateOut(b),
      out('hb', 'Height of a layer', '\\Delta z', b.dz, 'mm'),
      out('mFed', 'Powder used', 'm_p', b.mFed, 'g'),
      timeOut(b),
      { ...layersOut(b), primary: false },
      out('mPart', 'Mass of the part', 'm', b.mPart, 'g', false),
      out('El', 'Laser energy per length', 'P/v', b.P / b.vs, 'J/mm', false),
    ],
    steps: [
      { title: '1. Volume deposited per second (mass balance)', tex: `\\dot{V} = \\frac{\\eta\\,\\dot{m}}{\\rho} = \\frac{${texNum(b.eta)}\\times ${texNum(b.mdot)}}{${texNum(b.rho)}} = ${texQ((b.Vdot * 60) / 1000, 'cm^3/min')} = ${texQ(b.Vdot, 'mm^3/s')}` },
      { title: '2. Height of a layer', tex: `\\Delta z = \\frac{\\dot{V}}{v\\,w} = \\frac{${texNum(b.Vdot)}}{${texNum(b.vs)}\\times ${texNum(b.w)}} = ${texQ(b.dz, 'mm')}\\\\${texLayers(b)}` },
      { title: '3. Powder used', tex: `m_p = \\frac{\\rho V_{\\text{part}}}{\\eta} = \\frac{${texNum(b.rho)}\\times ${texNum(b.V / 1000)}}{${texNum(b.eta)}} = ${texQ(b.mFed, 'g')}` },
      { title: '4. Build time', tex: texTime(b) },
    ],
    warnings,
  };
}

function lom(b: LomValues): ComputeResult {
  if (b.a >= b.B) return fail(`The part (side ${fmt(b.a, 3)} mm) does not fit into the sheet square of ${fmt(b.B, 3)} mm.`);
  return {
    ok: true,
    outputs: [
      out('tCut', 'Cutting time of a layer', 't_c', b.tCut, 's'),
      out('use', 'Share of the sheet that becomes the part', 'k', b.use * 100, '%'),
      layersOut(b),
      timeOut(b),
      out('Lcut', 'Cutting length of a layer', 'L_c', b.Lpart + b.Lframe + b.Lwaste, 'mm', false),
    ],
    steps: [
      { title: '1. Mean section of the part', tex: `${texSection(b)}\\\\a = \\sqrt{A} = ${texQ(b.a, 'mm')}` },
      { title: '2. Cutting length: outline, frame and waste cubes', tex: `L_c = 4a + 4B + \\frac{2(B^2-A)}{c} = ${texNum(b.Lpart)} + ${texNum(b.Lframe)} + ${texNum(b.Lwaste)} = ${texQ(b.Lpart + b.Lframe + b.Lwaste, 'mm')}\\\\t_c = \\frac{L_c}{v_c} = ${texQ(b.tCut, 's')}`, note: 'The waste is cut into cubes, so that it can be taken out after the build.' },
      { title: '3. Build time', tex: `${texLayers(b)}\\\\t_{\\text{build}} = N_{\\text{layers}}\\,(t_c + t_{\\text{layer}}) = ${texNum(b.N)}\\,(${texNum(b.tCut)} + ${texNum(b.tL)}) = ${texQ(b.t, 'min')}` },
      { title: '4. Use of the sheet', tex: `k = \\frac{V_{\\text{part}}}{B^2 N_{\\text{layers}} \\Delta z} = ${texQ(b.use * 100, '%')}` },
    ],
    warnings: [KNOWN],
  };
}

export function compute(v: Values): ComputeResult {
  const b = solve(v);
  switch (b.mode) {
    case 'sla': return sla(b as SlaValues);
    case 'dlp': return dlp(b as DlpValues);
    case 'mjet': return mjet(b as JetValues);
    case 'binder': return binder(b as BinderValues);
    case 'ded': return ded(b as DedValues);
    case 'lom': return lom(b as LomValues);
    case 'fff': return fff(b);
    default: return bed(b, v);
  }
}

// ───────────────────────────── charts ─────────────────────────────

const TIME = 'Build time (min)';
/** Build time against one input, around its present value. */
function timeChart(v: Values, key: string, title: string, xLabel: string, label: string, xs: number[]): ChartSpec {
  const at = (x: number): [number, number] => [x, compute({ ...v, [key]: x }).outputs.find((o) => o.key === 't')?.value ?? NaN];
  return { id: `am-time-${key}`, title, xLabel, yLabel: TIME, series: [{ label, points: xs.map(at).filter(([, y]) => Number.isFinite(y)) }], marker: at(num(v, key)) };
}
const around = (x: number, lo = 0.3, hi = 2.5, n = 45) => linspace(x * lo, x * hi, n);

export function charts(v: Values): ChartSpec[] {
  const b = solve(v);
  const TITLE = 'Additive Build Time vs. Layer Thickness Δz';
  const XZ = 'Layer thickness Δz (mm)';
  const TZ = 't_build(Δz)';
  switch (b.mode) {
    case 'fff':
      return [{ id: 'am-time', title: TITLE, xLabel: XZ, yLabel: TIME, series: [{ label: TZ, points: linspace(0.05, 0.5, 45).map((dz) => [dz, scanBuild({ ...v, dz }).t]) }] }];
    case 'sla': {
      const q = b as SlaValues;
      return [
        { id: 'am-curve', title: 'Working curve of the resin', xLabel: 'Exposure E (mJ/cm²)', yLabel: 'Cure depth C_d (mm)', series: [{ label: 'C_d(E)', points: linspace(q.Ec, Math.max(q.Emax, q.Ec) * 2.5, 60).map((E) => [E, q.Dp * Math.log(E / q.Ec)]) }, { label: 'layer Δz', dashed: true, points: [[q.Ec, q.dz], [Math.max(q.Emax, q.Ec) * 2.5, q.dz]] }], marker: [q.Emax, q.Cd] },
        timeChart(v, 'dzSla', TITLE, XZ, TZ, around(q.dz)),
      ];
    }
    case 'dlp': {
      const q = b as DlpValues;
      return [
        { id: 'am-exp', title: 'Exposure time vs. cure depth', xLabel: 'Cure depth C_d (mm)', yLabel: 'Exposure time (s)', series: [{ label: 't_exp(C_d)', points: around(q.Cd, 0.1, 2.5).map((c) => [c, (q.Ec * Math.exp(c / q.Dp)) / q.I]) }], marker: [q.Cd, q.tExp] },
        timeChart(v, 'dzDlp', TITLE, XZ, TZ, around(q.dz)),
      ];
    }
    case 'mjet':
      return [timeChart(v, 'uJet', 'Build time vs. use of the nozzles', 'Share of droplets in the part (%)', 't_build(u)', linspace(2, 60, 59))];
    case 'binder': {
      const q = b as BinderValues;
      return [{ id: 'am-shrink', title: 'Shrinkage vs. density of the powder bed', xLabel: 'Relative density of the powder bed (%)', yLabel: 'Linear shrinkage (%)', series: [{ label: 's(φ_g)', points: linspace(35, Math.min(80, q.phiS * 100), 46).map((p) => [p, (1 - Math.cbrt(p / 100 / q.phiS)) * 100]) }], marker: [q.phiG * 100, q.s * 100] }];
    }
    case 'ded': {
      const q = b as DedValues;
      return [
        { id: 'am-bead', title: 'Layer height vs. travel speed', xLabel: 'Travel speed v (mm/s)', yLabel: 'Layer height (mm)', series: [{ label: 'Δz(v)', points: around(q.vs, 0.3, 3).map((s) => [s, q.Vdot / (s * q.w)]) }], marker: [q.vs, q.dz] },
        timeChart(v, 'mdot', 'Build time vs. powder feed rate', 'Powder feed rate (g/min)', 't_build(ṁ)', around(q.mdot, 0.4, 2.5)),
      ];
    }
    case 'lom':
      return [timeChart(v, 'pCube', 'Build time vs. size of the waste cubes', 'Side of the waste cubes (mm)', 't_build(c)', around(num(v, 'pCube'), 0.3, 3))];
    default: {
      const Vd = b.Vdot;
      const P = beamPower(v);
      const key = b.mode === 'sls' ? 'dzSls' : b.mode === 'ebm' ? 'dzEbm' : 'dzBed';
      return [
        timeChart(v, key, TITLE, XZ, TZ, around(b.dz)),
        { id: 'am-energy', title: 'Energy density vs. scan speed', xLabel: 'Scan speed (mm/s)', yLabel: 'Energy density (J/mm³)', series: [{ label: 'E_v(v_s)', points: around(b.vs, 0.3, 2.5).map((s) => [s, P / ((Vd / b.vs) * s)]) }], marker: [b.vs, P / Vd] },
      ];
    }
  }
}
