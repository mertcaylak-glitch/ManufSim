/**
 * Parameters and formulas of the machining module.
 * The solver, the drawings and the 3D scenes all read the cut from here.
 */
import { DEG } from '../../core/numeric';
import type { Values } from '../../core/types';
import { num, str } from '../../core/values';
import type { Material } from '../../materials/materials';

export type MachMode = 'turning' | 'passes' | 'taper' | 'facing' | 'grooving' | 'threading' | 'boring' | 'drilling' | 'milling' | 'end_milling' | 'face_milling' | 'broaching' | 'economics';
const MODES: MachMode[] = ['turning', 'passes', 'taper', 'facing', 'grooving', 'threading', 'boring', 'drilling', 'milling', 'end_milling', 'face_milling', 'broaching', 'economics'];

/** Operations whose cutting speed is V = π·D_avg·N; the others use the outer, drill or cutter diameter. */
export const usesDavg = (mode: MachMode) => mode === 'turning' || mode === 'passes' || mode === 'taper' || mode === 'boring';
export const isMilling = (mode: MachMode) => mode === 'milling' || mode === 'end_milling' || mode === 'face_milling';

/** One group of equal turning passes: roughing or finishing. */
export interface PassGroup {
  kind: 'rough' | 'finish';
  /** Number of passes, diameter before and after the group and their mean. */
  n: number;
  D0: number;
  D1: number;
  Davg: number;
  /** Spindle speed (rpm), V = π·D_avg·N (m/min), feed (mm/rev), feed speed (mm/min), time of one pass (min). */
  N: number;
  V: number;
  f: number;
  v: number;
  t: number;
}

export interface CutPass {
  kind: PassGroup['kind'];
  D0: number;
  D1: number;
  d: number;
  N: number;
  f: number;
  /** min */
  t: number;
  /** mm³/min at the mean diameter of this pass */
  MRR: number;
}

export interface PassPlan {
  groups: PassGroup[];
  passes: CutPass[];
  /** Total cutting time, min. */
  t: number;
}

export interface PassInput {
  D0: number;
  Df: number;
  L: number;
  nFin: number;
  rough: { d: number; f: number; speed: number };
  finish: { d: number; f: number; speed: number };
  /** The speeds are cutting speeds (m/min) instead of spindle speeds (rpm). */
  fromV: boolean;
}

export const MAX_PASSES = 200;

/**
 * Roughing and finishing passes: the finishing stock n_f·d_f is set aside first, the
 * rest is divided into passes of at most d_r. One spindle speed per group, from the mean diameter of the group.
 * Returns a message when the passes do not fit.
 */
export function planPasses(q: PassInput): PassPlan | string {
  const total = (q.D0 - q.Df) / 2;
  if (!(q.Df > 0 && total > 0)) return 'The final diameter D_f must be positive and smaller than the initial diameter D₀.';
  const stock = q.nFin * q.finish.d;
  if (stock > total * (1 + 1e-9)) return `The finishing passes would remove ${+stock.toPrecision(4)} mm, but the total depth (D₀ − D_f)/2 is only ${+total.toPrecision(4)} mm.`;
  const nRough = Math.max(0, Math.ceil((total - stock) / q.rough.d - 1e-9));
  if (nRough + q.nFin > MAX_PASSES) return `These depths need ${nRough + q.nFin} passes: use a larger depth of cut (at most ${MAX_PASSES} passes are planned).`;
  const Dmid = q.Df + 2 * stock;
  const group = (kind: PassGroup['kind'], n: number, D0: number, D1: number, c: PassInput['rough']): PassGroup => {
    const Davg = (D0 + D1) / 2;
    const N = q.fromV ? (c.speed * 1000) / (Math.PI * Davg) : c.speed;
    return { kind, n, D0, D1, Davg, N, V: (Math.PI * Davg * N) / 1000, f: c.f, v: c.f * N, t: q.L / (c.f * N) };
  };
  const groups: PassGroup[] = [];
  if (nRough > 0) groups.push(group('rough', nRough, q.D0, Dmid, q.rough));
  if (q.nFin > 0) groups.push(group('finish', q.nFin, Dmid, q.Df, q.finish));
  const passes = groups.flatMap((g) => {
    const step = g.kind === 'rough' ? q.rough.d : q.finish.d;
    return Array.from({ length: g.n }, (_, i): CutPass => {
      const D0 = g.D0 - 2 * i * step;
      const D1 = i === g.n - 1 ? g.D1 : D0 - 2 * step;
      const d = (D0 - D1) / 2;
      return { kind: g.kind, D0, D1, d, N: g.N, f: g.f, t: g.t, MRR: ((Math.PI * (D0 + D1)) / 2) * d * g.f * g.N };
    });
  });
  return { groups, passes, t: groups.reduce((s, g) => s + g.n * g.t, 0) };
}

/** Cutting force of one pass (N): given, or F_c = P/V = u_t·f·d with u_t in W·s/mm³ = 1000 N/mm². */
export const passForce = (p: MachParams, q: CutPass) => (p.powerFromFc ? p.FcGiven : 1000 * p.ut * q.f * q.d);

/** Taylor constants from two tool-life tests: V₁T₁ⁿ = V₂T₂ⁿ = C. */
export function taylorFit(V1: number, T1: number, V2: number, T2: number) {
  const n = Math.log(V1 / V2) / Math.log(T2 / T1);
  return { n, C: V1 * Math.pow(T1, n) };
}

/** Overtravel of an end mill that cuts at the side of the part, at each end. */
export const endMillApproach = (D: number, w: number) => (w >= D / 2 ? D / 2 : Math.sqrt(Math.max(0, D * w - w * w)));

export interface MachParams {
  mode: MachMode;
  D: number;
  Dsmall: number;
  Lcut: number;
  N: number;
  f: number;
  d: number;
  wMill: number;
  zTeeth: number;
  point: number;
  Vbroach: number;
  pitch: number;
  threadPitch: number;
  passes: number;
  climb: boolean;
  lcKalp: boolean;
  /** Drilling: the path counts the drill point, the starting height above the surface, or both. */
  drillPath: 'point' | 'clearance' | 'both';
  hClear: number;
  nHoles: number;
  /** Feed of the retraction and of the moves between holes (mm/rev, 0 = not counted) and the length of those moves (mm). */
  fRapid: number;
  moveLen: number;
  /** Roughing and finishing passes, or why they do not fit; largest depth of a roughing pass. */
  plan?: PassPlan | string;
  dRough: number;
  /** The user gave V (m/min) and N follows from it. */
  fromV: boolean;
  powerFromFc: boolean;
  FcGiven: number;
  ut: number;
  eta: number;
  rake: number;
  muTool: number;
  C_taylor: number;
  n_taylor: number;
}

/** Diameter that links the given cutting speed and the spindle speed. */
export function speedDiameter(p: Pick<MachParams, 'mode' | 'D' | 'd' | 'Dsmall'>): number {
  if (p.mode === 'turning') return p.D - p.d;
  if (p.mode === 'boring') return p.D + p.d;
  if (p.mode === 'taper') return p.D - (p.D - p.Dsmall) / 4;
  return p.D;
}

export function readMach(v: Values, m: Pick<Material, 'ut'>): MachParams {
  const md = str(v, 'mode');
  const fit = str(v, 'taylorFrom') === 'tests' ? taylorFit(num(v, 'VT1'), num(v, 'TT1'), num(v, 'VT2'), num(v, 'TT2')) : undefined;
  const mode = (MODES as string[]).includes(md) ? (md as MachMode) : 'turning';
  const path = str(v, 'drillPath');
  const p: MachParams = {
    mode,
    D: num(v, 'D'),
    Dsmall: num(v, 'Dsmall'),
    Lcut: num(v, 'Lcut'),
    N: num(v, 'N'),
    f: num(v, 'f'),
    d: num(v, 'd'),
    wMill: num(v, 'wMill'),
    zTeeth: Math.max(1, Math.round(num(v, 'zTeeth') || 1)),
    point: num(v, 'point') || 118,
    Vbroach: num(v, 'Vbroach'),
    pitch: num(v, 'pitch'),
    threadPitch: num(v, 'threadPitch'),
    passes: Math.max(1, Math.round(num(v, 'passes') || 1)),
    climb: str(v, 'millDir') === 'climb',
    lcKalp: str(v, 'lcRule') !== 'exact',
    drillPath: path === 'clearance' || path === 'both' ? path : 'point',
    hClear: num(v, 'hClear') || 0,
    nHoles: Math.max(1, Math.round(num(v, 'nHoles') || 1)),
    fRapid: num(v, 'fRapid') || 0,
    moveLen: num(v, 'moveLen') || 0,
    dRough: num(v, 'dRough'),
    fromV: str(v, 'speedBasis') === 'V' && mode !== 'broaching' && mode !== 'economics',
    powerFromFc: str(v, 'powerBasis') === 'Fc',
    FcGiven: num(v, 'FcGiven'),
    ut: m.ut,
    eta: num(v, 'eta') || 100,
    rake: num(v, 'rake'),
    muTool: num(v, 'muTool'),
    C_taylor: fit ? fit.C : num(v, 'C_taylor'),
    n_taylor: fit ? fit.n : num(v, 'n_taylor'),
  };
  if (mode === 'passes') {
    const s = p.fromV ? 'V' : 'N';
    p.plan = planPasses({
      D0: p.D,
      Df: num(v, 'DfPass'),
      L: p.Lcut,
      nFin: Math.max(0, Math.round(num(v, 'nFin') || 0)),
      rough: { d: p.dRough, f: num(v, 'fRough'), speed: num(v, `${s}Rough`) },
      finish: { d: num(v, 'dFin'), f: num(v, 'fFin'), speed: num(v, `${s}Fin`) },
      fromV: p.fromV,
    });
    // the first pass is the heaviest one: it decides the power, the force and the chip
    if (typeof p.plan !== 'string') Object.assign(p, { N: p.plan.passes[0].N, f: p.plan.passes[0].f, d: p.plan.passes[0].d });
    return p;
  }
  if (p.fromV) p.N = (num(v, 'Vin') * 1000) / (Math.PI * speedDiameter(p));
  if (isMilling(mode) && str(v, 'feedBasis') === 'table') p.f = num(v, 'vTable') / (p.N * p.zTeeth);
  return p;
}

export interface MachSolution {
  /** largest cutting speed (at the outer diameter), m/min */
  V_mmin: number;
  /** cutting speed V = π·D_avg·N for straight turning cuts: given speed, tool life, main result (m/min) */
  V_tool: number;
  V_ms: number;
  /** average cutting speed used for the cutting force, m/s */
  Vavg_ms: number;
  Davg: number;
  feedRate_mmmin: number;
  MRR_mm3min: number;
  MRR_mm3s: number;
  /** Extra travel added to l (one end): cutter overtravel, drill point and / or starting height. */
  approach: number;
  /** Drilling: height of the point cone and the starting height that is counted (mm); all holes with the rapid moves (s). */
  pointA: number;
  clear: number;
  tAll_s: number;
  Pc: number;
  Pgross: number;
  Fc: number;
  Ft: number;
  Torque_Nm: number;
  tm_s: number;
  T_life_min: number;
  partsPerTool: number;
  betaDeg: number;
  phiDeg: number;
  rc: number;
  tc: number;
  gammaShear: number;
  tauS: number;
  teeth: number;
  engaged: number;
  /** Width of the orthogonal-cutting model (turning: d, grooving: tool width, taper: mean depth). */
  chipW: number;
  /** Milling: undeformed chip thickness t_c = 2f√(d/D). */
  tcMill: number;
  /** Specific energy implied by the power (= u_t, or P/MRR when F_c is given). */
  utUsed: number;
  /** Threading: thread depth h; taper: removed volume (mm³) and half-angle (°). */
  threadDepth: number;
  volume: number;
  taperDeg: number;
}

export function solveMachining(p: MachParams, N = p.N): MachSolution {
  const omega = (2 * Math.PI * N) / 60;
  let V_mmin: number;
  let Vavg_mmin: number;
  let Davg = p.D;
  let feedRate = p.f * N;
  let MRR: number; // mm³/min
  let tm_min: number;
  let approach = 0;
  let teeth = 0;
  let engaged = 0;
  let chipW = p.d;
  let tcMill = 0;
  let threadDepth = 0;
  let volume = 0;
  let taperDeg = 0;
  let pointA = 0;
  let clear = 0;
  let tAll: number | undefined;
  let V_tool: number | undefined;
  let tEdge: number | undefined;

  switch (p.mode) {
    case 'passes': {
      const plan = p.plan as PassPlan;
      const first = plan.passes[0];
      const g = plan.groups[0];
      Davg = (first.D0 + first.D1) / 2;
      V_mmin = (Math.PI * first.D0 * N) / 1000;
      Vavg_mmin = (Math.PI * Davg * N) / 1000;
      V_tool = (Math.PI * g.Davg * N) / 1000;
      MRR = Math.PI * Davg * p.d * p.f * N;
      tm_min = plan.t;
      tEdge = g.n * (p.Lcut / feedRate);
      break;
    }
    case 'taper': {
      // large end D₀ = D, small end D₁; one pass along l with the compound rest / taper attachment
      const D0 = p.D;
      const D1 = p.Dsmall;
      volume = (Math.PI * p.Lcut * D0 * D0) / 4 - (Math.PI * p.Lcut * (D0 * D0 + D0 * D1 + D1 * D1)) / 12;
      chipW = (D0 - D1) / 4;
      Davg = D0 - chipW;
      V_mmin = (Math.PI * D0 * N) / 1000;
      Vavg_mmin = (Math.PI * Davg * N) / 1000;
      tm_min = p.Lcut / feedRate;
      MRR = volume / tm_min;
      taperDeg = Math.atan((D0 - D1) / (2 * p.Lcut)) / DEG;
      break;
    }
    case 'grooving':
      // radial plunge, tool width w: removed ring π w d (D − d) in t = d/(fN)
      Davg = p.D - p.d;
      chipW = p.wMill;
      V_mmin = (Math.PI * p.D * N) / 1000;
      Vavg_mmin = (Math.PI * Davg * N) / 1000;
      tm_min = p.d / feedRate;
      volume = Math.PI * p.wMill * p.d * (p.D - p.d);
      MRR = Math.PI * Davg * p.wMill * p.f * N;
      break;
    case 'threading': {
      threadDepth = 0.6134 * p.threadPitch;
      Davg = p.D - threadDepth;
      chipW = threadDepth;
      feedRate = p.threadPitch * N;
      V_mmin = (Math.PI * p.D * N) / 1000;
      Vavg_mmin = (Math.PI * Davg * N) / 1000;
      tm_min = (p.passes * p.Lcut) / feedRate;
      // V-groove: area p·h/2 per pitch ⇒ h/2 per unit length, around the mean circumference
      volume = Math.PI * Davg * (threadDepth / 2) * p.Lcut;
      MRR = volume / tm_min;
      break;
    }
    case 'turning':
    case 'economics':
      Davg = p.D - p.d;
      V_mmin = (Math.PI * p.D * N) / 1000;
      Vavg_mmin = (Math.PI * Davg * N) / 1000;
      MRR = Math.PI * Davg * p.d * p.f * N;
      tm_min = p.Lcut / feedRate;
      break;
    case 'boring':
      Davg = p.D + p.d;
      V_mmin = (Math.PI * (p.D + 2 * p.d) * N) / 1000;
      Vavg_mmin = (Math.PI * Davg * N) / 1000;
      MRR = Math.PI * Davg * p.d * p.f * N;
      tm_min = p.Lcut / feedRate;
      break;
    case 'facing':
      Davg = p.D / 2;
      V_mmin = (Math.PI * p.D * N) / 1000;
      Vavg_mmin = V_mmin / 2;
      tm_min = p.D / 2 / feedRate;
      MRR = ((Math.PI * p.D * p.D) / 4) * p.d / tm_min;
      break;
    case 'drilling':
      V_mmin = (Math.PI * p.D * N) / 1000;
      Vavg_mmin = V_mmin;
      pointA = 0.5 * p.D * Math.tan((90 - p.point / 2) * DEG);
      clear = p.drillPath === 'point' ? 0 : p.hClear;
      approach = (p.drillPath === 'clearance' ? 0 : pointA) + clear;
      MRR = ((Math.PI * p.D * p.D) / 4) * feedRate;
      tm_min = (p.Lcut + approach) / feedRate;
      tAll = p.nHoles * tm_min + (p.fRapid > 0 ? (p.nHoles * (p.Lcut + approach) + p.moveLen) / (p.fRapid * N) : 0);
      break;
    case 'end_milling': {
      feedRate = p.f * p.zTeeth * N;
      V_mmin = (Math.PI * p.D * N) / 1000;
      Vavg_mmin = V_mmin;
      MRR = p.wMill * p.d * feedRate;
      approach = endMillApproach(p.D, p.wMill);
      tm_min = (p.Lcut + 2 * approach) / feedRate;
      // thickest point of the chip: t = f·sin ψ, the full feed once the cutter is engaged beyond its axis
      const u = Math.min(1, p.wMill / p.D);
      tcMill = p.f * (u >= 0.5 ? 1 : 2 * Math.sqrt(u * (1 - u)));
      break;
    }
    case 'milling':
    case 'face_milling':
      feedRate = p.f * p.zTeeth * N;
      V_mmin = (Math.PI * p.D * N) / 1000;
      Vavg_mmin = V_mmin;
      MRR = p.wMill * p.d * feedRate;
      approach = p.mode === 'milling' ? Math.sqrt(Math.max(0, p.lcKalp ? p.D * p.d : p.d * (p.D - p.d))) : p.D / 2;
      tm_min = (p.Lcut + (p.mode === 'milling' ? approach : 2 * approach)) / feedRate;
      tcMill = 2 * p.f * Math.sqrt(p.d / p.D);
      break;
    default: {
      // broaching: linear cut, f = rise per tooth, d = total depth
      V_mmin = p.Vbroach;
      Vavg_mmin = p.Vbroach;
      teeth = Math.ceil(p.d / p.f - 1e-9);
      engaged = Math.max(1, Math.floor(p.Lcut / p.pitch));
      const v_mm_min = p.Vbroach * 1000;
      feedRate = v_mm_min;
      MRR = engaged * p.wMill * p.f * v_mm_min;
      tm_min = (teeth * p.pitch + p.Lcut) / v_mm_min;
    }
  }

  const MRR_mm3s = MRR / 60;
  const Vavg_ms = Vavg_mmin / 60;
  // P = u_t·MRR, or from a given cutting force: P = F_c·V_avg (Torque = F_c·D_avg/2, Power = Torque·ω)
  const Pc = p.powerFromFc ? p.FcGiven * Vavg_ms : p.ut * MRR_mm3s;
  const Fc = p.powerFromFc ? p.FcGiven : Vavg_ms > 0 ? Pc / Vavg_ms : 0;
  const Torque_Nm = p.mode === 'broaching' ? 0 : omega > 0 ? Pc / omega : 0;
  V_tool ??= usesDavg(p.mode) ? Vavg_mmin : V_mmin;
  const T_life_min = V_tool > 0 ? Math.pow(p.C_taylor / V_tool, 1 / p.n_taylor) : Infinity;

  const betaDeg = Math.atan(p.muTool) / DEG;
  const phiDeg = 45 + p.rake / 2 - betaDeg / 2;
  const phi = phiDeg * DEG;
  const alpha = p.rake * DEG;
  const rc = Math.sin(phi) / Math.cos(phi - alpha);
  const gammaShear = 1 / Math.tan(phi) + Math.tan(phi - alpha);
  const Ft = Fc * Math.tan((betaDeg - p.rake) * DEG);
  // Orthogonal model of turning: t₀ = f, w = d
  const Fs = Fc * Math.cos(phi) - Ft * Math.sin(phi);
  const tauS = (Fs * Math.sin(phi)) / (p.f * chipW);

  return {
    V_mmin,
    V_tool,
    V_ms: V_mmin / 60,
    Vavg_ms,
    Davg,
    feedRate_mmmin: feedRate,
    MRR_mm3min: MRR,
    MRR_mm3s,
    approach,
    pointA,
    clear,
    tAll_s: (tAll ?? tm_min) * 60,
    Pc,
    Pgross: Pc / (p.eta / 100),
    Fc,
    Ft,
    Torque_Nm,
    tm_s: tm_min * 60,
    T_life_min,
    partsPerTool: T_life_min / (tEdge ?? tm_min),
    betaDeg,
    phiDeg,
    rc,
    tc: p.f / rc,
    gammaShear,
    tauS,
    teeth,
    engaged,
    chipW,
    tcMill,
    utUsed: MRR_mm3s > 0 ? Pc / MRR_mm3s : 0,
    threadDepth,
    volume,
    taperDeg,
  };
}
