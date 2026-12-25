/**
 * Impression-die forging of a round part with hub, web and rim. The metal flow is calculated (scripts/sim, case f_round) for
 * a billet twice as high as the finished hub; radii and heights are scaled to the projected area and to h_f, so the height of
 * the section is always the h of the solver and the volume is kept. A taller billet is first upset evenly.
 */
import { lerp } from '../../core/numeric';
import type { Pt } from '../../core/geometry2d';
import flow from '../flow/data/f_round.json';
import { linesAt, type FlowFile } from '../flow/material';

const F: FlowFile = flow;
/** Half height of the closed hub, radii of the cavity rim, the land, the die block and the finished flash (px of the calculation). */
const HUB = 44;
export const RIM = 90;
export const LAND = 96;
const BLOCK = 126;
const FLASH = Math.max(...linesAt(F, 1)[0].map((q) => q.x));
/** Half thickness of the flash in the land. */
const LAND_T = 3;

export interface Impression {
  /** mm per px of the calculation, radial and axial. */
  kr: number;
  kh: number;
  /** Radii in mm. */
  rRim: number;
  rLand: number;
  rBlock: number;
  rFlash: number;
  /** Flash thickness in the land at closed dies, mm. */
  t: number;
}

export function impression(Aproj: number, hf: number): Impression {
  const rFlash = Math.sqrt(Aproj / Math.PI);
  const kr = rFlash / FLASH;
  const kh = hf / (2 * HUB);
  return { kr, kh, rRim: RIM * kr, rLand: LAND * kr, rBlock: BLOCK * kr, rFlash, t: 2 * LAND_T * kh };
}

export interface ImpressionState {
  /** Upper right quarter of the metal, mm: x = radius, y = height above the parting plane; from the outside to the axis. */
  surface: Pt[];
  /** Lines scribed into the metal. */
  grid: Pt[][];
}

/** Metal at the height h (mm). */
export function impressionState(im: Impression, h: number): ImpressionState {
  const H = h / im.kh / 2;
  // above the calculated billet: even upsetting
  const tall = Math.max(1, H / (2 * HUB));
  const u = Math.min(1, Math.max(0, 1 - (Math.min(H, 2 * HUB) - HUB) / HUB));
  const [sx, sy] = [im.kr / Math.sqrt(tall), im.kh * tall];
  const map = (l: Pt[]) => l.map((q) => ({ x: q.x * sx, y: -q.y * sy }));
  const [surface, ...grid] = linesAt(F, u);
  const top = -h / 2 / sy;
  // the face under the hub of the die is flat
  return { surface: map(surface.map((q) => (q.y < top + 1.3 ? { x: q.x, y: top } : q))), grid: grid.map(map) };
}

/** Half outline of a die, mm: x = radius, y = height above the parting plane at closed dies; `back` = metal behind the hub. */
export function dieHalf(im: Impression, back: number): Pt[] {
  const face = F.die.filter((q) => q[1] > -100 && q[0] >= 0 && q[0] < 137).map(([x, y]) => ({ x: x * im.kr, y: -y * im.kh }));
  const hub = HUB * im.kh;
  // from the axis outwards, the gutter ends in the block
  const from = face[0].x < face[face.length - 1].x ? face : [...face].reverse();
  const last = from.filter((q) => q.x < im.rBlock);
  return [{ x: 0, y: hub }, ...last, { x: im.rBlock, y: last[last.length - 1].y }, { x: im.rBlock, y: hub + back }, { x: 0, y: hub + back }];
}

/** Radius of the metal at the parting plane, mm. */
export const frontRadius = (s: ImpressionState) => Math.max(...s.surface.map((q) => q.x));

/** Share of the calculated press stroke between two heights, for tests. */
export const strokeAt = (im: Impression, h: number) => lerp(1, 0, Math.min(1, Math.max(0, (h / im.kh / 2 - HUB) / HUB)));
