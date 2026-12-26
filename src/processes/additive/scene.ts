/**
 * Kinematics of fused filament fabrication and of the powder beds (pure, no React). The animation shows two consecutive
 * layers at mid-height of the build. The footprint is the mean section a × a with a = √(V/H), so one layer takes
 * A/(v_s h), the same scan time per layer as compute(). FFF runs in real time proportions; the powder beds show readable
 * shares of the picture time, their clock counts the real seconds.
 */
import { clamp, lerp } from '../../core/numeric';
import type { FrameProbe, Values } from '../../core/types';
import { clock, twice, type Clock, type StageDef } from './clock';
import { solve, type AmBuild } from './model';

export const SHEET = { W: 760, H: 372, main: 484, px: 496, pw: 252 };
/** Filament diameter (mm), standard 1.75 mm system. */
export const FIL = 1.75;

export type AmValues = AmBuild;
/** The slicing relations of compute(). */
export const amValues = (v: Values): AmValues => solve(v);

// ───────────────────────────── FFF raster ─────────────────────────────

/** Perimeter loop (centre line h/2 inside the edge), a link, then serpentine roads along y stepping h in x. */
export function raster(a: number, h: number) {
  const hh = Math.min(h, a / 4);
  const nr = Math.max(1, Math.round((a - 2 * hh) / hh));
  const Lper = 4 * (a - hh);
  const Lroad = Math.max(0, a - 3 * hh);
  const link = hh * Math.SQRT2;
  const Linf = nr * Lroad + (nr - 1) * hh;
  return { hh, nr, Lper, Lroad, link, Linf, L: Lper + link + Linf };
}

/** Nozzle position (mm, footprint corner at 0,0) after s mm of path. */
export function rasterAt(a: number, h: number, s: number): { x: number; y: number; road: number; dir: 1 | -1; along: number } {
  const r = raster(a, h);
  const hh = r.hh;
  const q = clamp(s, 0, r.L);
  if (q < r.Lper) {
    const side = a - hh;
    const k = Math.min(3, Math.floor(q / side));
    const u = q - k * side;
    const c = [
      [hh / 2, hh / 2, 1, 0],
      [a - hh / 2, hh / 2, 0, 1],
      [a - hh / 2, a - hh / 2, -1, 0],
      [hh / 2, a - hh / 2, 0, -1],
    ][k];
    return { x: c[0] + c[2] * u, y: c[1] + c[3] * u, road: -1, dir: 1, along: q };
  }
  if (q < r.Lper + r.link) {
    const u = (q - r.Lper) / r.link;
    return { x: lerp(hh / 2, 1.5 * hh, u), y: lerp(hh / 2, 1.5 * hh, u), road: -1, dir: 1, along: q };
  }
  const t = q - r.Lper - r.link;
  const i = Math.min(r.nr - 1, Math.floor(t / (r.Lroad + hh)));
  const w = t - i * (r.Lroad + hh);
  const xi = 1.5 * hh + i * hh;
  const dir: 1 | -1 = i % 2 === 0 ? 1 : -1;
  if (w <= r.Lroad || i === r.nr - 1) {
    const ww = Math.min(w, r.Lroad);
    return { x: xi, y: dir > 0 ? 1.5 * hh + ww : a - 1.5 * hh - ww, road: i, dir, along: ww };
  }
  return { x: xi + (w - r.Lroad), y: dir > 0 ? a - 1.5 * hh : 1.5 * hh, road: i, dir, along: r.Lroad };
}

export interface LayerStage {
  name: string;
  kind: 'perimeter' | 'infill' | 'z';
  layer: 0 | 1;
  dt: number;
}

/** Stages of two layers with their real durations (s); the Z step gets at least 3 % of the view (else it is over in a blink). */
function twoLayers(path: number, vs: number, tL: number, n: number, per: number): { stages: LayerStage[]; T: number } {
  const tz = Math.max(tL, 0.06 * (path / vs));
  const stages: LayerStage[] = [
    { name: `Perimeter ${n}`, kind: 'perimeter', layer: 0, dt: per / vs },
    { name: `Infill ${n}`, kind: 'infill', layer: 0, dt: (path - per) / vs },
    { name: 'Z step', kind: 'z', layer: 1, dt: tz },
    { name: `Perimeter ${n + 1}`, kind: 'perimeter', layer: 1, dt: per / vs },
    { name: `Infill ${n + 1}`, kind: 'infill', layer: 1, dt: (path - per) / vs },
  ];
  return { stages, T: stages.reduce((s, x) => s + x.dt, 0) };
}

function locate(stages: LayerStage[], T: number, progress: number) {
  const tNow = clamp(progress, 0, 1) * T;
  let acc = 0;
  for (let i = 0; i < stages.length; i++) {
    const st = stages[i];
    if (tNow <= acc + st.dt || i === stages.length - 1) return { i, st, tau: clamp(tNow - acc, 0, st.dt), tNow };
    acc += st.dt;
  }
  return { i: 0, st: stages[0], tau: 0, tNow };
}

export const stageEnds = (stages: LayerStage[], T: number): [string, number][] => {
  let acc = 0;
  return stages.map((s) => {
    acc += s.dt;
    return [s.name, acc / T];
  });
};

export interface FffFrame {
  stages: LayerStage[];
  T: number;
  tNow: number;
  stage: number;
  /** Layer being deposited (0 = layer n, 1 = layer n + 1), path length done in it (mm), nozzle position (mm). */
  layer: 0 | 1;
  s: number;
  x: number;
  y: number;
  road: number;
  dir: 1 | -1;
  /** Nozzle tip height above the top of layer n − 1, in layers (1 while depositing layer n, 2 for layer n + 1). */
  zTip: number;
  extruding: boolean;
  /** Extruded road length since the start (mm) and the filament pushed in (mm): continuity A_f s_f = h Δz L. */
  deposited: number;
  filament: number;
}

export function fffFrame(g: AmValues, progress: number): FffFrame {
  const r = raster(g.a, g.h);
  const { stages, T } = twoLayers(r.L, g.vs, g.tL, g.n, r.Lper + r.link);
  const { i, st, tau, tNow } = locate(stages, T, progress);
  const layer = st.layer;
  let s = 0;
  let zTip = layer + 1;
  let extruding = true;
  if (st.kind === 'perimeter') s = g.vs * tau;
  else if (st.kind === 'infill') s = r.Lper + r.link + g.vs * tau;
  else {
    // Z step: lift one layer during the first third, travel back to the perimeter start
    extruding = false;
    const u = tau / st.dt;
    zTip = 1 + clamp(u / 0.3, 0, 1);
    const end = rasterAt(g.a, g.h, r.L);
    const start = rasterAt(g.a, g.h, 0);
    const w = clamp((u - 0.3) / 0.7, 0, 1);
    return { stages, T, tNow, stage: i, layer: 1, s: 0, x: lerp(end.x, start.x, w), y: lerp(end.y, start.y, w), road: -1, dir: 1, zTip, extruding, deposited: r.L, filament: (r.L * g.h * g.dz) / ((Math.PI * FIL * FIL) / 4) };
  }
  const pos = rasterAt(g.a, g.h, s);
  const deposited = (layer === 1 ? r.L : 0) + s;
  return { stages, T, tNow, stage: i, layer, s, x: pos.x, y: pos.y, road: pos.road, dir: pos.dir, zTip, extruding, deposited, filament: (deposited * g.h * g.dz) / ((Math.PI * FIL * FIL) / 4) };
}

// ───────────────────────────── powder beds ─────────────────────────────

/** Schematic chamber: wells (px), drawn layer thickness, dosing factor 2. */
export const BED = { y: 236, doseX: [30, 140], buildX: [160, 340], overX: [362, 432], L: 8, dose: 2, blade: 8 };

export type BedPhase = 'recoat' | 'heat' | 'scan' | 'dry';

export interface BedFrame extends Clock<BedPhase> {
  phase: BedPhase;
  /** Platform lowered (layers, 0..2), dosing piston raised (layers), blade x (px), blade lifted on the return. */
  lowered: number;
  dosed: number;
  blade: number;
  lifted: boolean;
  /** Powder heap in front of the blade (px²) and the fresh layer laid up to x (px). */
  heap: number;
  laidTo: number;
  /** Scan: contour done (0..1), drawn tracks done (float) out of `nd`, spot (mm), staggered offset of this layer (mm). */
  contour: number;
  hatches: number;
  nd: number;
  spot: { x: number; y: number };
  offset: number;
}

/** Hatch count across the footprint. The drawing shows at most `ND` tracks, each standing for several hatches. */
export const hatchCount = (a: number, h: number) => Math.max(1, Math.round(a / h));
export const ND = 18;

const BED_STAGES: Record<'sls' | 'lpbf' | 'ebm' | 'binder', (g: AmValues) => Omit<StageDef<BedPhase>, 'layer'>[]> = {
  sls: (g) => [{ name: 'Lower, spread', kind: 'recoat', share: 0.42, s: g.tL }, { name: 'Sinter', kind: 'scan', share: 0.58, s: g.tScan }],
  lpbf: (g) => [{ name: 'Lower, recoat', kind: 'recoat', share: 0.4, s: g.tL }, { name: 'Melt', kind: 'scan', share: 0.6, s: g.tScan }],
  ebm: (g) => [{ name: 'Lower, rake', kind: 'recoat', share: 0.36, s: 0.6 * g.tL }, { name: 'Preheat', kind: 'heat', share: 0.16, s: 0.4 * g.tL }, { name: 'Melt', kind: 'scan', share: 0.48, s: g.tScan }],
  binder: (g) => [{ name: 'Lower, spread', kind: 'recoat', share: 0.42, s: 0.4 * g.tL }, { name: 'Print binder', kind: 'scan', share: 0.42, s: 0.4 * g.tL }, { name: 'Dry', kind: 'dry', share: 0.16, s: 0.2 * g.tL }],
};

/** One frame of a powder bed: lower and spread, (preheat,) scan or print, (dry). */
export function bedFrame(g: AmValues, progress: number): BedFrame {
  const c = clock(twice(BED_STAGES[g.mode as keyof typeof BED_STAGES](g), g.n, 'scan'), progress);
  const { layer, u, kind } = c;
  const nd = Math.min(ND, hatchCount(g.a, g.h > 0 ? g.h : g.a / ND));
  const [d0, d1] = BED.doseX;
  const doseArea = BED.dose * BED.L * (d1 - d0);
  const offset = layer === 1 ? g.a / nd / 2 : 0;
  const base = { ...c, phase: kind, nd, offset, contour: 0, hatches: 0, spot: { x: 0, y: g.a / 2 } };
  if (kind === 'recoat') {
    const low = clamp(u / 0.2, 0, 1);
    const sweep = clamp((u - 0.2) / 0.6, 0, 1);
    const back = clamp((u - 0.8) / 0.2, 0, 1);
    const blade = u < 0.8 ? lerp(d0 - 10, BED.overX[1] + 6, sweep) : lerp(BED.overX[1] + 6, d0 - 10, back);
    const laidTo = u < 0.2 ? BED.buildX[0] : u < 0.8 ? clamp(blade, BED.buildX[0], BED.buildX[1]) : BED.buildX[1];
    return { ...base, lowered: layer + low, dosed: layer * BED.dose + BED.dose * low, blade, lifted: u >= 0.8, heap: heapArea(doseArea, u < 0.2 ? d0 - 10 : u < 0.8 ? blade : BED.overX[1] + 6) * (u < 0.2 ? low : 1), laidTo };
  }
  const still = { ...base, lowered: layer + 1, dosed: (layer + 1) * BED.dose, blade: d0 - 10, lifted: false, heap: 0, laidTo: BED.buildX[1] };
  if (kind === 'heat') return still;
  if (kind === 'dry') return { ...still, contour: 1, hatches: nd };
  return { ...still, ...scanPath(g.a, nd, u, offset) };
}

/** Contour (a fifth of the picture time), then `nd` tracks to and fro: what is done after the share u, and the spot (mm). */
export function scanPath(a: number, nd: number, u: number, offset: number): { contour: number; hatches: number; spot: { x: number; y: number } } {
  const contour = clamp(u / 0.2, 0, 1);
  if (contour < 1) {
    const s = contour * 4;
    const k = Math.min(3, Math.floor(s));
    const w = (s - k) * a;
    return { contour, hatches: 0, spot: [{ x: w, y: 0 }, { x: a, y: w }, { x: a - w, y: a }, { x: 0, y: a - w }][k] };
  }
  const hatches = Math.min(nd, ((u - 0.2) / 0.8) * nd);
  const j = Math.min(nd - 1, Math.floor(hatches));
  const w = hatches >= nd ? 1 : hatches - j;
  return { contour, hatches, spot: { x: Math.min(a, (j + 0.5) * (a / nd) + offset), y: j % 2 === 0 ? w * a : (1 - w) * a } };
}

/**
 * Powder in front of the blade at blade position x (px²): the dose, less what was laid as one layer over the
 * build well and what fell into the overflow.
 */
export function heapArea(dose: number, x: number): number {
  const [b0, b1] = BED.buildX;
  const laid = BED.L * clamp(x - b0, 0, b1 - b0);
  const over = x > BED.overX[0] ? Math.max(0, dose - BED.L * (b1 - b0)) * clamp((x - BED.overX[0]) / (BED.overX[1] - BED.overX[0]), 0, 1) : 0;
  return Math.max(0, dose - laid - over);
}

// ───────────────────────────── physics probe ─────────────────────────────

/** Bead drawn in the end view: px per mm. */
export const beadScale = (g: AmValues) => Math.min(36 / g.h, 24 / g.dz, 400);

export function bedProbe(g: AmValues, progress: number): FrameProbe {
  const f = bedFrame(g, progress);
  const sweeping = f.phase === 'recoat' && !f.lifted && f.blade > BED.buildX[0] && f.blade < BED.buildX[1];
  return { conserving: false, front: f.lowered * BED.L, gaps: sweeping ? { 'recoater on the bed': 0 } : {}, rigid: { blade: BED.blade }, schematic: true };
}

export function fffProbe(g: AmValues, progress: number): FrameProbe {
  const f = fffFrame(g, progress);
  const k1 = beadScale(g);
  return {
    conserving: false,
    front: f.tNow,
    // the nozzle tip rides one layer height above the layer below while it deposits
    gaps: f.extruding ? { 'nozzle tip on the bead': (f.zTip - (f.layer + 1)) * g.dz * k1 } : {},
    rigid: { orifice: g.h * k1 },
    final: [
      { name: 'road width', drawnMm: (g.h * k1) / k1, expectedMm: g.h },
      { name: 'layer height', drawnMm: (g.dz * k1) / k1, expectedMm: g.dz },
    ],
  };
}
