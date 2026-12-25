/**
 * Declarative drawing list for the process animations. A scene function (pure, no React) returns
 * shapes in drawn px; `ShapeView` paints them. Paints are roles resolved against the material palette
 * and the technical-drawing patterns in `TechDefs` (ISO 128 section hatching, sand, refractory, melts …),
 * so every scene stays testable without rendering.
 */
import type { Pt } from './geometry2d';
import type { FrameProbe } from './types';

export type Paint =
  // ── workpiece (resolved against the material palette)
  | 'work' // stock material (palette base)
  | 'fresh' // freshly formed / machined surface (palette machined)
  | 'shade' // palette shadow (outlines, hidden faces)
  | 'chip'
  // ── tooling cut by the section plane (hatched; alternate the angle between touching parts)
  | 'die' // 45° hatch
  | 'die2' // 135° hatch
  | 'tool' // hardened punch / roll: darker, close 45° hatch
  | 'tool2' // the same at 135°
  // ── solid bodies seen from outside (not sectioned)
  | 'ram'
  | 'steel'
  | 'frame'
  | 'carbide'
  | 'copper'
  | 'graphite'
  | 'brass'
  // ── mould & refractory media
  | 'sand'
  | 'sandcore'
  | 'shell'
  | 'plaster'
  | 'ceramic'
  | 'refractory'
  | 'foam'
  | 'wax'
  | 'rubber'
  | 'wheel' // bonded abrasive
  | 'stone' // honing / superfinishing stone
  | 'powder'
  // ── hot metal
  | 'hot' // hot-worked stock, horizontal bar (core hotter than the surface)
  | 'hotv' // the same for a vertical bar
  | 'melt'
  | 'mush'
  // ── polymers & composites
  | 'polymelt'
  | 'polymer'
  | 'pellet'
  | 'resin'
  | 'fiber'
  // ── fluids
  | 'fluid'
  | 'water'
  | 'oil'
  | 'slurry'
  | 'gas'
  // ── annotation
  | 'accent'
  | 'force'
  | 'velocity'
  | 'heat'
  | 'spark'
  | 'glue'
  | 'crack'
  | 'edge' // tool outline
  | 'ink'
  | 'bg'
  | 'muted'
  | 'none';

/** Gradient in drawn px: stops are [offset 0..1, css colour, opacity?]. */
export type Grad =
  | { g: 'lin'; a: Pt; b: Pt; stops: [number, string, number?][] }
  | { g: 'rad'; c: Pt; r: number; stops: [number, string, number?][] };

/** Paint role, raw css colour (`#…`, `rgb(…)`, `var(…)`) or a gradient. */
export type Fill = Paint | Grad | `#${string}` | `rgb${string}` | `var(${string}`;

export type Shape =
  | {
      k: 'poly';
      pts: Pt[];
      /** Openings (even-odd fill). */
      holes?: Pt[][];
      fill?: Fill;
      stroke?: Fill;
      w?: number;
      op?: number;
      dash?: string;
      /** Shade as a cylinder whose axis is parallel to x / y (external view of a round part). */
      cyl?: 'x' | 'y';
      /** Hatch origin: give a point fixed to the part so that the hatching moves with it (default: pts[0]). */
      at?: Pt;
      /** Hatch rotation in degrees for rotating parts. */
      rot?: number;
    }
  /** `note`: a pointer that belongs to a text; it goes when the labels are switched off. */
  | { k: 'line'; pts: Pt[]; stroke: Fill; w?: number; op?: number; dash?: string; join?: 'round' | 'miter'; cap?: 'butt' | 'round'; note?: boolean }
  | { k: 'circle'; c: Pt; r: number; fill?: Fill; stroke?: Fill; w?: number; op?: number; dash?: string; ball?: boolean; rot?: number }
  | { k: 'text'; at: Pt; text: string; anchor?: 'start' | 'middle' | 'end'; size?: number; tone?: 'note' | 'muted' | 'title' | 'on'; fill?: Fill }
  /** ISO 129 dimension: extension lines from a and b, dimension line offset by `off` px (left of a→b is positive). */
  | { k: 'dim'; a: Pt; b: Pt; off: number; text: string }
  /** Leader line from the text to a feature. */
  | { k: 'leader'; to: Pt; at: Pt; text: string; anchor?: 'start' | 'middle' | 'end' }
  /** Vector arrow (velocity, force, flow). */
  | { k: 'vec'; a: Pt; b: Pt; stroke?: Fill; w?: number; text?: string; both?: boolean; op?: number }
  /** ISO 128 centre line (long-dash dot). */
  | { k: 'axis'; a: Pt; b: Pt }
  /** `panel`: a chart or detail beside the drawing; its text stays when the labels are switched off. */
  | { k: 'group'; shapes: Shape[]; clip?: Pt[]; /** Further outlines joined with `clip`. */ clips?: Pt[][]; op?: number; tf?: string; panel?: boolean };

export interface Scene {
  shapes: Shape[];
  hud: [string, string][];
  phase: string;
  /** Process stages for the strip under the drawing: [name, end of the stage in 0..1]. */
  stages?: [string, number][];
  /** What the drawing shows, e.g. "Axial section". */
  view?: string;
  /** Geometry for the physics invariant tests (volume, contact, monotone front). */
  probe?: FrameProbe;
}

export const rect = (x: number, y: number, w: number, h: number): Pt[] => [
  { x, y },
  { x: x + w, y },
  { x: x + w, y: y + h },
  { x, y: y + h },
];

/** Mirror points about the horizontal line y = y0 (half sections of axisymmetric parts). */
export const mirrorY = (pts: readonly Pt[], y0: number): Pt[] => pts.map((q) => ({ x: q.x, y: 2 * y0 - q.y }));
export const mirrorX = (pts: readonly Pt[], x0: number): Pt[] => pts.map((q) => ({ x: 2 * x0 - q.x, y: q.y }));
export const shift = (pts: readonly Pt[], dx: number, dy: number): Pt[] => pts.map((q) => ({ x: q.x + dx, y: q.y + dy }));
export const rotate = (pts: readonly Pt[], c: Pt, a: number): Pt[] =>
  pts.map((q) => ({ x: c.x + (q.x - c.x) * Math.cos(a) - (q.y - c.y) * Math.sin(a), y: c.y + (q.x - c.x) * Math.sin(a) + (q.y - c.y) * Math.cos(a) }));

/** Gear-like outline: n teeth of height h on radius r (root), rotated by a. */
export function gearPts(c: Pt, r: number, h: number, n: number, a: number, toothFrac = 0.5): Pt[] {
  const out: Pt[] = [];
  const step = (2 * Math.PI) / n;
  for (let i = 0; i < n; i++) {
    const a0 = a + i * step;
    const w = step * toothFrac;
    const flank = w * 0.22;
    for (const [ang, rad] of [
      [a0, r],
      [a0 + flank, r + h],
      [a0 + w - flank, r + h],
      [a0 + w, r],
    ] as const)
      out.push({ x: c.x + rad * Math.cos(ang), y: c.y + rad * Math.sin(ang) });
  }
  return out;
}

/** The paints visited by a scene, groups included (used by tests). */
export function flattenShapes(shapes: readonly Shape[]): Shape[] {
  return shapes.flatMap((s) => (s.k === 'group' ? [s, ...flattenShapes(s.shapes)] : [s]));
}
