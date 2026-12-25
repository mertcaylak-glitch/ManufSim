import type { Values } from '../../core/types';
import { fmt } from '../../core/format';
import { num, str } from '../../core/values';
import { bisect, clamp, DEG } from '../../core/numeric';
import type { Material, MaterialGroup } from '../../materials/materials';

/**
 * Extrusion mechanics (Kalpakjian Ch. 6).
 * Units: mm, mm², MPa, N (MPa·mm² = N), mm/s, W, J.
 *
 *   R = A0/Af,  ε = ln R,  Ȳ = K εⁿ/(n+1)
 *   Case 1 ideal       p = Ȳ ln R
 *   Case 2 slab        p = Ȳ (1 + tanα/μ)[R^(μ cotα) − 1]
 *   Case 3 empirical   p = Ȳ (a + b ln R)
 *   work split         p = p_ideal (1 + redundant%) / (1 − friction%)  
 *   hot                p = K_e ln R
 *   F = p A0,  P = F v_ram,  l_f = R l0,  v_exit = R v_ram
 */

export type Temp = 'cold' | 'hot';
export type Model = 'ideal' | 'slab' | 'empirical' | 'efficiency';
export type ExtrusionType = 'direct' | 'indirect' | 'hydrostatic' | 'lateral' | 'impact' | 'tube';
export type Shape = 'round' | 'square' | 'rect' | 'area';

const TYPES: ExtrusionType[] = ['direct', 'indirect', 'hydrostatic', 'lateral', 'impact', 'tube'];
const MODELS: Model[] = ['ideal', 'slab', 'empirical', 'efficiency'];
const SHAPES: Shape[] = ['round', 'square', 'rect', 'area'];

function pick<T extends string>(v: string, allowed: readonly T[], fallback: T): T {
  return (allowed as readonly string[]).includes(v) ? (v as T) : fallback;
}

export interface ExtrusionParams {
  temp: Temp;
  model: Model;
  type: ExtrusionType;
  shape: Shape;
  D0: number;
  L0: number;
  Df: number;
  /** tube: mandrel (bore) diameter */
  Dm: number;
  /** impact: punch diameter = inner diameter of the can */
  Dp: number;
  sa: number;
  sb: number;
  AfIn: number;
  holes: number;
  alpha: number; // die half-angle, degrees
  mu: number;
  a: number;
  b: number;
  redundant: number; // % of ideal work
  friction: number; // % of total work
  container: 'off' | 'on';
  k: number; // extrusion constant K_e, MPa (hot)
  v: number; // ram speed, mm/s
  butt: number; // discard (butt) length left in the container, mm
  vExitMax: number; // mm/s, 0 = unchecked
  pressCap: number; // MN, 0 = unchecked
  K: number;
  n: number;
  group: MaterialGroup;
}

export function readParams(v: Values, m: Pick<Material, 'K' | 'n' | 'group'>): ExtrusionParams {
  const type = pick(str(v, 'type'), TYPES, 'direct');
  const singlePort = type === 'tube' || type === 'impact';
  return {
    temp: str(v, 'temp') === 'hot' ? 'hot' : 'cold',
    model: pick(str(v, 'model'), MODELS, 'slab'),
    type,
    shape: pick(str(v, 'shape'), SHAPES, 'round'),
    D0: num(v, 'D0'),
    L0: num(v, 'L0'),
    Df: num(v, 'Df'),
    Dm: num(v, 'Dm') || 0,
    Dp: num(v, 'Dp') || 0,
    sa: num(v, 'sa'),
    sb: num(v, 'sb'),
    AfIn: num(v, 'AfIn'),
    holes: singlePort ? 1 : Math.max(1, Math.round(num(v, 'holes') || 1)),
    alpha: num(v, 'alpha'),
    mu: num(v, 'mu'),
    a: num(v, 'a'),
    b: num(v, 'b'),
    redundant: num(v, 'redundant'),
    friction: num(v, 'friction'),
    container: str(v, 'container') === 'on' ? 'on' : 'off',
    k: num(v, 'k'),
    v: num(v, 'v'),
    butt: Math.max(0, num(v, 'butt') || 0),
    vExitMax: Math.max(0, num(v, 'vExitMax') || 0),
    pressCap: Math.max(0, num(v, 'pressCap') || 0),
    K: m.K,
    n: m.n,
    group: m.group,
  };
}

/** Billet (container) cross-section; a tube billet is pierced by the mandrel. */
export function billetArea(p: Pick<ExtrusionParams, 'type' | 'D0' | 'Dm'>): number {
  const full = (Math.PI * p.D0 ** 2) / 4;
  return p.type === 'tube' ? full - (Math.PI * p.Dm ** 2) / 4 : full;
}

/** Cross-sectional area of ONE die opening (tube: annulus; impact: can wall annulus), mm². */
export function singleHoleArea(p: Pick<ExtrusionParams, 'type' | 'shape' | 'D0' | 'Df' | 'Dm' | 'Dp' | 'sa' | 'sb' | 'AfIn'>): number {
  if (p.type === 'tube') return (Math.PI * (p.Df ** 2 - p.Dm ** 2)) / 4;
  if (p.type === 'impact') return (Math.PI * (p.D0 ** 2 - p.Dp ** 2)) / 4;
  switch (p.shape) {
    case 'round':
      return (Math.PI * p.Df ** 2) / 4;
    case 'square':
      return p.sa ** 2;
    case 'rect':
      return p.sa * p.sb;
    default:
      return p.AfIn;
  }
}

/** Area the ram/punch pressure acts on: the billet area, or the punch face in backward (impact) extrusion. */
export function loadedArea(p: Pick<ExtrusionParams, 'type' | 'Dp'>, A0: number): number {
  return p.type === 'impact' ? (Math.PI * p.Dp ** 2) / 4 : A0;
}

/** Ȳ = K εⁿ / (n + 1) */
export function averageFlowStress(K: number, n: number, eps: number): number {
  return eps <= 0 ? 0 : (K * eps ** n) / (n + 1);
}

/** Slab-method pressure: p = Ȳ (1 + tanα/μ) [R^(μ cotα) − 1]; reduces to Ȳ ln R as μ → 0. */
export function slabPressure(Ybar: number, R: number, mu: number, alphaDeg: number): number {
  const B = mu / Math.tan(alphaDeg * DEG);
  if (!(B > 1e-9)) return Ybar * Math.log(R);
  return Ybar * (1 + 1 / B) * (R ** B - 1);
}

export interface DiePressure {
  eps: number;
  Ybar: number;
  pIdeal: number;
  p: number;
}

/** Die pressure for a given cold formulation (hot extrusion ignores the model). */
export function pressureFor(model: Model, p: ExtrusionParams, R: number): DiePressure {
  const eps = Math.log(R);
  if (p.temp === 'hot') return { eps, Ybar: NaN, pIdeal: p.k * eps, p: p.k * eps };
  const Ybar = averageFlowStress(p.K, p.n, eps);
  const pIdeal = Ybar * eps;
  let pd: number;
  switch (model) {
    case 'slab':
      pd = slabPressure(Ybar, R, p.mu, p.alpha);
      break;
    case 'empirical':
      pd = Ybar * (p.a + p.b * eps);
      break;
    case 'efficiency':
      pd = (pIdeal * (1 + p.redundant / 100)) / (1 - p.friction / 100);
      break;
    default:
      pd = pIdeal;
  }
  return { eps, Ybar, pIdeal, p: pd };
}

/** Die pressure (excluding container friction) for extrusion ratio R with the selected model. */
export function diePressure(p: ExtrusionParams, R: number): DiePressure {
  return pressureFor(p.model, p, R);
}

export function usesContainerFriction(p: ExtrusionParams): boolean {
  return p.temp === 'cold' && p.container === 'on' && (p.type === 'direct' || p.type === 'lateral' || p.type === 'tube');
}

export interface ExtrusionSolution extends DiePressure {
  A0: number;
  AfSingle: number;
  Af: number;
  R: number;
  /** product speed / ram speed (= R; for impact extrusion = A_punch / A_wall) */
  Rkin: number;
  /** area the ram pressure acts on */
  Aload: number;
  L0: number;
  /** useful ram travel = L0 − butt */
  stroke: number;
  /** container-friction pressure per mm of remaining billet length (sticking shear Ȳ/2 on the container wall) */
  cRate: number;
  /** extra pressure from billet–container friction at the start of the stroke */
  pContainer0: number;
  pMax: number;
  Fsteady: number;
  Fmax: number;
  /** W, at maximum force */
  P: number;
  /** J, work for one billet */
  work: number;
  lf: number;
  vExit: number;
  t: number;
  useContainer: boolean;
}

export function solveAreas(p: ExtrusionParams, A0: number, Af: number, AfSingle = Af / p.holes, Aload = loadedArea(p, A0)): ExtrusionSolution {
  const R = A0 / Af;
  const d = diePressure(p, R);
  const useContainer = usesContainerFriction(p);
  // Friction force τ·π·D0·L with τ = Ȳ/2, spread over the billet area: Δp = Ȳ·π·D0·L / (2 A0)  (= 2Ȳ L/D0 for a solid billet).
  const cRate = useContainer ? (0.5 * d.Ybar * Math.PI * p.D0) / A0 : 0;
  const stroke = Math.max(0, p.L0 - p.butt);
  const pContainer0 = cRate * p.L0;
  const pMax = d.p + pContainer0;
  const Fsteady = d.p * Aload;
  const Fmax = pMax * Aload;
  const work = (Fsteady * stroke + cRate * Aload * (p.L0 * stroke - (stroke * stroke) / 2)) / 1000;
  const Rkin = p.type === 'impact' ? Aload / Af : R;
  return {
    ...d,
    A0,
    AfSingle,
    Af,
    R,
    Rkin,
    Aload,
    L0: p.L0,
    stroke,
    cRate,
    pContainer0,
    pMax,
    Fsteady,
    Fmax,
    P: (Fmax * p.v) / 1000,
    work,
    // impact: wall height above the base = R·(l0 − l_butt) (the wall top itself rises Rkin·stroke above the slug top)
    lf: (p.type === 'impact' ? R : Rkin) * stroke,
    vExit: Rkin * p.v,
    t: stroke / p.v,
    useContainer,
  };
}

export function solve(p: ExtrusionParams): ExtrusionSolution {
  const A0 = billetArea(p);
  const AfSingle = singleHoleArea(p);
  return solveAreas(p, A0, AfSingle * p.holes, AfSingle);
}

/** Geometry problems that make the configuration physically impossible (empty list = OK). */
export function geometryErrors(p: ExtrusionParams): string[] {
  const errs: string[] = [];
  if (p.type === 'tube') {
    if (!(p.Dm > 0 && p.Dm < p.Df)) errs.push('Mandrel diameter D_m must be positive and smaller than the tube outer diameter D_f.');
    if (!(p.Df < p.D0)) errs.push('Tube outer diameter D_f must be smaller than the billet diameter D₀.');
  }
  if (p.type === 'impact' && !(p.Dp > 0 && p.Dp < p.D0)) {
    errs.push('Punch diameter D_p must be positive and smaller than the slug (die) diameter D₀.');
  }
  if (p.butt >= p.L0) errs.push('Butt (discard) length must be shorter than the billet length l₀.');
  return errs;
}

/** Fraction of stroke used for the (schematic) upsetting / breakthrough rise. */
export const RAMP = 0.04;

/** Ram force at stroke fraction s ∈ [0, 1] (container friction falls as the billet shortens). */
export function forceAt(sol: ExtrusionSolution, s: number): number {
  const x = clamp(s, 0, 1) * sol.stroke;
  const base = (sol.p + sol.cRate * (sol.L0 - x)) * sol.Aload;
  return s < RAMP ? base * Math.sqrt(Math.max(0, s) / RAMP) : base;
}

/** Largest extrusion ratio the press can deliver with the same billet (NaN if none). */
export function maxRatioForPress(p: ExtrusionParams, capN: number): number {
  if (p.type === 'impact') {
    const Dp = maxPunchDiameterForPress(p, capN);
    return Number.isFinite(Dp) ? p.D0 ** 2 / (p.D0 ** 2 - Dp ** 2) : NaN;
  }
  const A0 = billetArea(p);
  const f = (R: number) => solveAreas(p, A0, A0 / R).Fmax - capN;
  return bisect(f, 1 + 1e-9, 1e7);
}

/** Impact extrusion: largest punch (can inner) diameter the press can drive (NaN if none). */
export function maxPunchDiameterForPress(p: ExtrusionParams, capN: number): number {
  const f = (Dp: number) => solve({ ...p, Dp }).Fmax - capN;
  return bisect(f, p.D0 * 1e-4, p.D0 * (1 - 1e-7));
}

/** Largest billet diameter the press can extrude into the same product (NaN if none / not applicable). */
export function maxBilletDiameterForPress(p: ExtrusionParams, capN: number): number {
  if (p.type === 'impact') return NaN;
  const Af = singleHoleArea(p) * p.holes;
  const Dmin = Math.sqrt((4 * Af) / Math.PI + (p.type === 'tube' ? p.Dm ** 2 : 0)) * (1 + 1e-6);
  const f = (D: number) => solve({ ...p, D0: D }).Fmax - capN;
  return bisect(f, Dmin, Math.max(p.D0, Dmin * 2) * 4);
}

/** Smallest product size (per port) the press can extrude from this billet, from R_max (plain-text description). */
export function minProductForPress(p: ExtrusionParams, Rmax: number): string | null {
  if (!Number.isFinite(Rmax)) return null;
  const A0 = billetArea(p);
  const Af1 = A0 / (Rmax * p.holes);
  const f = (x: number) => fmt(x, 4);
  if (p.type === 'impact') {
    const Dp = Math.sqrt(Math.max(0, p.D0 ** 2 - (4 * A0) / Rmax / Math.PI));
    return `largest punch diameter D_p ≈ ${f(Dp)} mm`;
  }
  if (p.type === 'tube') return `smallest tube outer diameter D_f ≈ ${f(Math.sqrt((4 * Af1) / Math.PI + p.Dm ** 2))} mm (same mandrel)`;
  switch (p.shape) {
    case 'round':
      return `smallest rod diameter D_f ≈ ${f(Math.sqrt((4 * Af1) / Math.PI))} mm`;
    case 'square':
      return `smallest square side a ≈ ${f(Math.sqrt(Af1))} mm`;
    case 'rect': {
      const s = Math.sqrt(Af1 / (p.sa * p.sb));
      return `smallest section ≈ ${f(p.sa * s)} × ${f(p.sb * s)} mm (same aspect ratio)`;
    }
    default:
      return `smallest port area A_f,1 ≈ ${f(Af1)} mm²`;
  }
}

/** Typical maximum extrusion ratios (typical values): Al & Pb ≈ 400, steel ≈ 40, hard steel < 20. */
export function typicalMaxRatio(group: MaterialGroup): number {
  switch (group) {
    case 'Aluminum Alloys':
      return 400;
    case 'Carbon & Alloy Steels':
      return 40;
    case 'Stainless & Titanium':
      return 20;
    default:
      return 1000;
  }
}
