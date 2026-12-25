/**
 * Pure geometry + kinematics of the extrusion animations (no React).
 *
 * One radial px/mm scale per scene, so the drawn area ratio equals the computed extrusion ratio R;
 * the product length is always R × ram travel (it is clipped by the view, never clamped); rams,
 * dies and mandrels are rigid; the hydrostatic billet seals on the die cone; impact-extruded can
 * walls rise R × punch travel above the base.
 */
import type { FrameProbe } from '../../core/types';
import type { Pt } from '../../core/geometry2d';
import { flowMap, markerXs, section, type FlowMap } from '../../core/kinematics';
import { DEG, clamp } from '../../core/numeric';
import type { ExtrusionParams, ExtrusionSolution } from './physics';

export const VIEW = { W: 720, H: 265, cy: 132 };
const { W, cy } = VIEW;
const S0 = 18; // billet marker pitch (px)

/** Drawn half-height of ONE die opening in the longitudinal section, mm. */
function portHalfMm(p: ExtrusionParams, sol: ExtrusionSolution): number {
  if (p.type === 'tube') return p.Df / 2;
  if (p.type === 'impact') return (p.D0 - p.Dp) / 2;
  switch (p.shape) {
    case 'square':
    case 'rect':
      return p.sa / 2; // section along side a
    case 'round':
      return p.Df / 2;
    default:
      return Math.sqrt(sol.AfSingle / Math.PI);
  }
}

export interface Port {
  dy: number;
  half: number;
}

export interface HScene {
  type: 'direct' | 'indirect' | 'hydrostatic' | 'tube';
  k: number;
  halfH0: number;
  /** Container bore half-height (hydrostatic: billet + fluid annulus). */
  halfC: number;
  halfMandrel: number;
  ports: Port[];
  portsShown: number;
  flatDie: boolean;
  /** Section drawn exactly (round / equivalent round / tube): the drawn area ratio is R. */
  exactSection: boolean;
  xDieEnd: number;
  xDieStart: number;
  /** Hydrostatic: where the billet nose seals on the die cone. */
  xSeal: number;
  /** Left end of the billet at p = 0. */
  xBillet0: number;
  billetLenPx: number;
  strokeMax: number;
  R: number;
  map: FlowMap;
  schematic: boolean;
  /** Hydrostatic: plunger travel / billet travel = A_billet / A_container. */
  plungerRatio: number;
}

export function hScene(p: ExtrusionParams, sol: ExtrusionSolution): HScene {
  const type = p.type as HScene['type'];
  const halfH0 = clamp(18 + Math.sqrt(p.D0) * 3.4, 24, 58);
  const k = halfH0 / (p.D0 / 2);
  const halfMandrel = type === 'tube' ? (p.Dm / 2) * k : 0;
  const rawPort = portHalfMm(p, sol) * k;
  const portHalf = Math.max(type === 'tube' ? halfMandrel + 2 : 2.5, rawPort);
  let schematic = portHalf - rawPort > 0.25;
  const n = type === 'tube' ? 1 : p.holes;
  // ports that fit in a column through the section; real multi-hole dies place them on a circle
  const fitN = Math.max(1, Math.floor((2 * halfH0 - 4) / (2 * portHalf + 4)));
  const portsShown = n <= fitN ? n : Math.min(fitN, n % 2 === 0 ? 2 : 3);
  const pitch = (2 * halfH0) / portsShown;
  const ports: Port[] = Array.from({ length: portsShown }, (_, i) => ({ dy: -halfH0 + pitch * (i + 0.5), half: portHalf }));
  const flatDie = n > 1;
  const halfC = type === 'hydrostatic' ? halfH0 + 9 : halfH0;
  const xDieEnd = 400;
  const tanA = Math.tan(clamp(p.alpha, 8, 89) * DEG);
  const taper = flatDie ? 16 : clamp((halfC - portHalf) / tanA, 6, 85);
  const xDieStart = xDieEnd - taper;
  const xSeal = type === 'hydrostatic' && !flatDie ? xDieStart + (taper * (halfC - halfH0)) / Math.max(1e-6, halfC - portHalf) : xDieStart;
  const billetLenPx = clamp(80 + p.L0 * 0.5, 100, 220);
  const xBillet0 = xSeal - billetLenPx;
  const strokeMax = (billetLenPx * sol.stroke) / Math.max(1e-9, p.L0);
  // drawn R (sum of all ports, not only the ones visible in the section)
  const aOut = type === 'tube' ? section.tube(portHalf, halfMandrel) : n * section.round(portHalf);
  const aIn = type === 'tube' ? section.tube(halfH0, halfMandrel) : section.round(halfH0);
  // square / rectangular sections are drawn by one side: the speeds then follow the real R
  const exactSection = type === 'tube' || p.shape === 'round' || p.shape === 'area';
  const R = exactSection ? aIn / aOut : sol.R;
  if (exactSection && Math.abs(R / sol.R - 1) > 0.02) schematic = true;
  const aOutEff = aIn / R;
  // flow map through the die (sampled cone, radius linear in x)
  const pts: { x: number; a: number }[] = [];
  const xFrom = type === 'hydrostatic' ? xSeal : xDieStart;
  const rFrom = type === 'hydrostatic' ? halfH0 : halfC;
  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    const x = xFrom + (xDieEnd - xFrom) * t;
    const r = rFrom + (portHalf - rFrom) * t;
    const a = type === 'tube' ? section.tube(r, halfMandrel) : flatDie || !exactSection ? aIn + (aOutEff - aIn) * t : section.round(r);
    pts.push({ x, a });
  }
  const map = flowMap({ pts });
  const plungerRatio = type === 'hydrostatic' ? (halfH0 * halfH0) / (halfC * halfC) : 1;
  return { type, k, halfH0, halfC, halfMandrel, ports, portsShown, flatDie, exactSection, xDieEnd, xDieStart, xSeal, xBillet0, billetLenPx, strokeMax, R, map, schematic, plungerRatio };
}

export interface HFrame {
  stroke: number;
  /** Die x-offset (indirect: the die moves left). */
  dieShift: number;
  billetL: number;
  billetR: number;
  /** Ram / dummy-block face (direct, tube: pushes the billet; hydrostatic: plunger). */
  ramFace: number;
  /** Product front (ground frame). */
  front: number;
  markersBillet: number[];
  markersProduct: number[];
}

export function hFrame(sc: HScene, progress: number): HFrame {
  const stroke = progress * sc.strokeMax;
  if (sc.type === 'indirect') {
    const dieShift = -stroke;
    const ms = markerXs(sc.map, stroke, S0, sc.xBillet0 + stroke + 2, W * 4 + stroke).map((x) => x + dieShift);
    return {
      stroke,
      dieShift,
      billetL: sc.xBillet0,
      billetR: sc.xDieStart + dieShift,
      ramFace: sc.xDieEnd + dieShift,
      front: sc.xDieEnd + dieShift + sc.R * stroke,
      markersBillet: ms.filter((x) => x < sc.xDieStart + dieShift),
      markersProduct: ms.filter((x) => x > sc.xDieEnd + dieShift),
    };
  }
  const billetL = sc.xBillet0 + stroke;
  const ms = markerXs(sc.map, stroke, S0, billetL + 2, W * 4);
  return {
    stroke,
    dieShift: 0,
    billetL,
    billetR: sc.type === 'hydrostatic' ? sc.xSeal : sc.xDieStart,
    ramFace: sc.type === 'hydrostatic' ? sc.xBillet0 - 12 + stroke * sc.plungerRatio : billetL,
    front: sc.xDieEnd + sc.R * stroke,
    markersBillet: ms.filter((x) => x < (sc.type === 'hydrostatic' ? sc.xSeal : sc.xDieStart)),
    markersProduct: ms.filter((x) => x > sc.xDieEnd),
  };
}

/** Upper half-section of the material (for the volume probe), revolved about y = cy. */
export function hHalfSection(sc: HScene, f: HFrame): Pt[] {
  const top = (r: number) => cy - r;
  const port = sc.ports[0].half;
  const m = sc.halfMandrel;
  const xs = sc.type === 'hydrostatic' ? sc.xSeal : sc.xDieStart + f.dieShift;
  const xe = sc.xDieEnd + f.dieShift;
  return [
    { x: f.billetL, y: top(m) },
    { x: f.billetL, y: top(sc.halfH0) },
    { x: xs, y: top(sc.halfH0) },
    { x: xe, y: top(port) },
    { x: f.front, y: top(port) },
    { x: f.front, y: top(m) },
  ];
}

// ───────────────────────────── lateral ─────────────────────────────

export interface LateralFrame {
  cx: number;
  halfH0: number;
  yBot: number;
  yTop0: number;
  yBilletTop: number;
  xFace: number;
  ports: Port[];
  front: number;
  ramLen: number;
  markersBillet: number[];
  markersProduct: number[];
  schematic: boolean;
  R: number;
}

export function lateralFrame(p: ExtrusionParams, sol: ExtrusionSolution, progress: number): LateralFrame {
  const cx = 170;
  const halfH0 = clamp(16 + Math.sqrt(p.D0) * 3, 22, 48);
  const k = halfH0 / (p.D0 / 2);
  const raw = portHalfMm(p, sol) * k;
  const half = Math.max(2.5, raw);
  const yBot = 226;
  const billetLen = clamp(60 + p.L0 * 0.4, 80, 150);
  const yTop0 = yBot - billetLen;
  const n = p.holes;
  const fit = Math.max(1, Math.floor((billetLen * 0.5) / (2 * half + 4)));
  const shown = Math.min(n, fit);
  const ports: Port[] = Array.from({ length: shown }, (_, i) => ({ dy: -(half + i * (2 * half + 4)), half }));
  const R = (halfH0 * halfH0) / (n * half * half);
  const stroke = (progress * billetLen * sol.stroke) / Math.max(1e-9, p.L0);
  const yBilletTop = yTop0 + stroke;
  const xFace = cx + halfH0 + 40;
  const front = xFace + R * stroke;
  const markersBillet: number[] = [];
  for (let y = yTop0 + 10 + stroke; y < yBot - 2 * half - 6; y += S0) markersBillet.push(y);
  const markersProduct: number[] = [];
  const pitch = S0 * R;
  for (let x = xFace + ((R * stroke) % pitch); x < W + pitch; x += pitch) markersProduct.push(x);
  return { cx, halfH0, yBot, yTop0, yBilletTop, xFace, ports, front, ramLen: Math.max(30, yTop0 - 6), markersBillet, markersProduct, schematic: half - raw > 0.25 || shown < n, R };
}

// ───────────────────────────── impact ─────────────────────────────

export interface ImpactFrame {
  cx: number;
  k: number;
  cavHalf: number;
  punchHalf: number;
  wall: number;
  yCavBot: number;
  slugH: number;
  baseH: number;
  /** y of the top of the can wall. */
  yWallTop: number;
  yPunchTip: number;
  travel: number;
  R: number;
}

export function impactFrame(p: ExtrusionParams, sol: ExtrusionSolution, progress: number): ImpactFrame {
  const cx = 330;
  // one scale for radius and height; the slug must fit in the die
  const k = Math.min(64 / (p.D0 / 2), 120 / p.L0, 4);
  const cavHalf = (p.D0 / 2) * k;
  const punchHalf = (p.Dp / 2) * k;
  const wall = cavHalf - punchHalf;
  const yCavBot = 236;
  const slugH = p.L0 * k;
  const travel = progress * sol.stroke * k;
  const baseH = slugH - travel;
  // volume constancy: A0·Δh = A_wall·h_wall ⇒ wall height above the base = R·Δh
  const R = (cavHalf * cavHalf) / (cavHalf * cavHalf - punchHalf * punchHalf);
  const yBaseTop = yCavBot - baseH;
  return { cx, k, cavHalf, punchHalf, wall, yCavBot, slugH, baseH, yWallTop: yBaseTop - R * travel, yPunchTip: yBaseTop, travel, R };
}

// ───────────────────────────── probe ─────────────────────────────

export function extrusionProbe(p: ExtrusionParams, sol: ExtrusionSolution, progress: number): FrameProbe {
  if (p.type === 'impact') {
    const f = impactFrame(p, sol, progress);
    const base: Pt[] = [
      { x: f.cx, y: f.yCavBot },
      { x: f.cx + f.cavHalf, y: f.yCavBot },
      { x: f.cx + f.cavHalf, y: f.yWallTop },
      { x: f.cx + f.punchHalf, y: f.yWallTop },
      { x: f.cx + f.punchHalf, y: f.yPunchTip },
      { x: f.cx, y: f.yPunchTip },
    ];
    return {
      material: [{ pts: base, kind: 'revolve', axisX: f.cx }],
      front: -f.yWallTop,
      rigid: { punch: f.punchHalf, cavity: f.cavHalf },
      final: progress === 1 ? [{ name: 'base', drawnMm: f.baseH / f.k + 1e-9, expectedMm: p.L0 - sol.stroke + 1e-9 }] : undefined,
    };
  }
  if (p.type === 'lateral') {
    const f = lateralFrame(p, sol, progress);
    return { front: f.front, schematic: f.schematic };
  }
  const sc = hScene(p, sol);
  const f = hFrame(sc, progress);
  const probe: FrameProbe = {
    front: f.front,
    rigid: { dieTaper: sc.xDieEnd - sc.xDieStart },
    schematic: sc.schematic,
  };
  if (!sc.flatDie && sc.exactSection) probe.material = [{ pts: hHalfSection(sc, f), kind: 'revolve', axisY: cy }];
  if (sc.type === 'indirect') probe.gaps = { billetOnDie: f.billetR - (sc.xDieStart + f.dieShift) };
  return probe;
}
