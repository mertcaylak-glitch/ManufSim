/** Forging defects. The metal flow is calculated (scripts/sim), the pictures play it back. */
import type { Pt } from '../../core/geometry2d';
import { rect, type Scene, type Shape } from '../../core/shapes';
import { P, clipTo, inset, lead, line, poly, txt, vec } from '../../core/tech';
import good from '../flow/data/h_good.json';
import thick from '../flow/data/h_thick.json';
import thin from '../flow/data/h_thin.json';
import large from '../flow/data/r_large.json';
import small from '../flow/data/r_small.json';
import { linesAt, runs, type FlowFile } from '../flow/material';
import { CH, CRACK, pair, ramp } from './parts';

const CX = 184;
const YM = 160;
const FIBRE = '#7c2f0c';

interface Look {
  /** Centre of the section on the drawing, scale. */
  at: Pt;
  k: number;
  /** Dies taken apart after forging, px of the section. */
  apart: number;
  /** Late lines are cracks grown to this share. */
  crack: number;
  /** Surfaces that touch are laps. */
  laps: boolean;
}

/** Section of the forging between its dies at the share u of the stroke (x from the middle, y from the parting plane). */
export function forgePose(f: FlowFile, u: number, o: { apart: number; crack: number; laps: boolean }, reach = 172) {
  const L = linesAt(f, u);
  const full = f.kind === 'half';
  const surface = L[0];
  // the metal: the calculated half or quarter and its mirror images
  const right = full ? surface : [...surface, ...surface.slice(0, -1).reverse().map((q) => P(q.x, -q.y))];
  const body = [...right, ...[...right].reverse().map((q) => P(-q.x, q.y))];
  const nLate = f.late.length;
  const whole = (l: Pt[], s: number) => [...[...l].reverse().map((q) => P(-q.x, s * q.y)), ...l.map((q) => P(q.x, s * q.y))];
  const fibres = L.slice(1, L.length - nLate).flatMap((l) => (full || Math.abs(l[0].y) < 0.02 ? [whole(l, 1)] : [whole(l, 1), whole(l, -1)]));
  const dy = (f.open as number) * (1 - u) + o.apart;
  const top = Math.min(...f.die.filter((q) => q[1] > -120).map((q) => q[1])) - 30;
  const die = (s: 1 | -1): Pt[] => {
    const half = f.die.filter((q) => q[0] >= 0).map((q) => P(Math.min(q[0], reach), Math.max(q[1], top)));
    const y = (v: number) => s * (v - dy);
    return [P(-half[0].x, y(half[0].y)), ...half.map((q) => P(q.x, y(q.y))), ...[...half].reverse().map((q) => P(-q.x, y(q.y)))];
  };
  // surface of the web that no longer lies on the dies has been folded in
  const laps = o.laps && u > 0.94 ? runs(surface, (q) => q.x < 46 && Math.abs(q.y) < 7.2 + dy - o.apart, (q) => q.x > 0.4).flatMap((l) => [1, -1].map((s) => l.map((q) => P(s * q.x, q.y)))) : [];
  const grown = (l: Pt[]) => l.slice(0, Math.max(2, Math.round(o.crack * l.length)));
  const cracks = o.crack > 0 ? L.slice(L.length - nLate).flatMap((l) => [1, -1].flatMap((s) => (full ? [1] : [1, -1]).map((t) => grown(l).map((q) => P(s * q.x, t * q.y))))) : [];
  return { body, fibres, die, dy, laps, cracks };
}

function forging(f: FlowFile, u: number, o: Look): Shape[] {
  const { k, at } = o;
  const M = (x: number, y: number): Pt => P(at.x + k * x, at.y + k * y);
  const on = (l: readonly Pt[]) => l.map((q) => M(q.x, q.y));
  const { body: metal, fibres, die, dy, laps, cracks } = forgePose(f, u, o, k > 1 ? 260 : 172);
  const body = on(metal);
  return [
    poly(body, 'hot', { stroke: 'edge', w: 1.1 }),
    clipTo(body, fibres.map((l) => line(on(l), FIBRE, 0.55 * Math.sqrt(k), { op: 0.55 }))),
    poly(on(die(1)), 'die', { stroke: 'edge', w: 1.2, at: M(0, -dy) }),
    poly(on(die(-1)), 'die2', { stroke: 'edge', w: 1.2, at: M(0, dy) }),
    ...laps.map((l) => line(on(l), CRACK, 1.3 + 0.35 * k)),
    ...cracks.map((l) => line(on(l), CRACK, 1.1 + 0.35 * k)),
  ];
}

/** Stroke at the time p: quick approach, slow end, where the dies fill. */
export const stroke = (p: number) => { const s = ramp(p, 0.05, 0.86); return 1 - (1 - s) ** 1.55; };

export const apartAt = (p: number) => 15 * ramp(p, 0.9, 1) ** 1.4;
type CrackRange = [from: number, to: number, share: number];
export const crackShare = (u: number, c?: CrackRange) => (c ? c[2] * ramp(u, c[0], c[1]) : 0);
/** Data of the scenes: flow with the defect, sound flow, growth of the cracks. */
export const FORGED: Record<'laps' | 'internal_cracks' | 'small_fillets', { bad: FlowFile; good: FlowFile; crack?: CrackRange; laps?: boolean }> = {
  laps: { bad: thin, good, laps: true },
  internal_cracks: { bad: thick, good, crack: [0.78, 0.97, 0.74] },
  small_fillets: { bad: small, good: large, crack: [0.86, 0.98, 1] },
};

interface Zoom { x: number; y: number; k: number; title: string }
function column(f: FlowFile, p: number, z: Zoom, o: { crack?: CrackRange; laps?: boolean }): Shape[] {
  const u = stroke(p);
  const apart = apartAt(p);
  const crack = crackShare(u, o.crack);
  const look = { apart, crack, laps: !!o.laps };
  const [x0, y0, w, h] = [8, 284, 352, 116];
  return [
    clipTo(rect(6, 48, 356, 224), forging(f, u, { ...look, at: P(CX, YM), k: 1 })),
    // frame of the close-up
    poly(rect(CX + z.x - w / 2 / z.k, YM + z.y - (h - 18) / 2 / z.k, w / z.k, (h - 18) / z.k), 'none', { stroke: 'accent', w: 1, dash: '4 3', op: 0.8 }),
    ...inset(x0, y0, w, h, z.title, [clipTo(rect(x0 + 1, y0 + 18, w - 2, h - 19), forging(f, u, { ...look, at: P(x0 + w / 2 - z.k * z.x, y0 + 18 + (h - 18) / 2 - z.k * z.y), k: z.k }))]),
    ...(u > 0 && u < 1 ? [vec(P(CX, 26), P(CX, 46), 'velocity', undefined, 2.2)] : []),
  ];
}

const captions = (a: string, b: string): Shape[] => [txt(184, 418, a), txt(184, 433, b, 'middle', 'note')];

export function laps(p: number): Scene {
  const u = stroke(p);
  const z = { x: 0, y: 0, k: 2.7, title: 'Close-up: web' };
  return {
    shapes: pair(
      [...column(thin, p, z, { laps: true }), ...(u > 0.96 ? [lead(P(CX + 20, YM - 4), P(306, 36), 'Laps in the web', 'middle')] : u > 0.72 ? [lead(P(CX + 18, YM - 6), P(306, 36), 'The web buckles', 'middle')] : [lead(P(CX + 14, YM), P(306, 36), 'Thin web', 'middle')]), ...captions('Too little metal in the web of the blocked forging:', 'the ribs push it together, it buckles and folds on itself')],
      [...column(good, p, z, {}), lead(P(CX + 14, YM), P(306, 36), 'Thicker web', 'middle'), ...captions('Enough metal in the web:', 'the dies only press it, the fibres follow the shape')],
      'Web too thin', 'Right web volume', 10, CH,
    ),
    view: 'Section, finishing dies with two ribs and a web',
    phase: p < 0.05 ? 'blocked forging in the finishing dies' : u < 0.72 ? 'the dies close' : u < 0.96 ? 'the ribs fill, metal is pushed into the web' : p < 0.9 ? 'dies closed' : 'the dies open',
    stages: [['Dies close', 0.45], ['Web buckles', 0.75], ['Laps', 0.9], ['Dies open', 1]],
    hud: [['Defect', 'laps: metal folded on itself without welding'], ['Cause', 'insufficient volume of material in the web'], ['Remedy', 'thicker web in the blocked forging']],
  };
}

export function internalCracks(p: number): Scene {
  const u = stroke(p);
  const z = { x: 84, y: -14, k: 2, title: 'Close-up: rib' };
  return {
    shapes: pair(
      [...column(thick, p, z, { crack: FORGED.internal_cracks.crack }), ...(u > 0.88 ? [lead(P(CX + 78, YM - 18), P(306, 36), 'Crack through the rib', 'middle')] : [lead(P(CX + 14, YM), P(306, 36), 'Thick web', 'middle')]), ...captions('The ribs are already full when the web is still thick:', 'the excess metal shears through the ribs into the flash')],
      [...column(good, p, z, {}), ...captions('Web volume matched to the finished part:', 'ribs and web are filled together, little flash')],
      'Web too thick', 'Right web volume', 10, CH,
    ),
    view: 'Section, finishing dies with two ribs and a web',
    phase: u < 0.7 ? 'the die cavities are being filled' : u < 0.8 ? 'the ribs are full' : u < 0.99 ? 'excess metal flows through the ribs, cracks develop' : p < 0.9 ? 'cracks have run through the ribs' : 'the dies open',
    stages: [['Cavities fill', 0.47], ['Cracks in the ribs', 0.86], ['Dies open', 1]],
    hud: [['Defect', 'internal cracks through the ribs'], ['Cause', 'excess material flows past the filled ribs'], ['Remedy', 'thinner web in the blocked forging, larger fillets']],
  };
}

export function smallFillets(p: number): Scene {
  const u = stroke(p);
  const z = { x: 84, y: -26, k: 1.75, title: 'Close-up: corner of the die' };
  const corner = (f: FlowFile, x: number) => P(CX + x, YM - 9 - (f.open as number) * (1 - u));
  return {
    shapes: pair(
      [...column(small, p, z, { crack: FORGED.small_fillets.crack }), ...(u > 0.93 ? [lead(P(CX + 63, YM - 27), P(306, 36), 'Cold shut (lap)', 'middle')] : [lead(corner(small, 53), P(306, 36), 'Small fillet', 'middle')]), ...captions('The metal does not follow the sharp corner: it runs to the', 'far wall, turns back there and folds on itself')],
      [...column(large, p, z, {}), lead(P(corner(large, 46).x, corner(large, 46).y - 8), P(306, 36), 'Large fillet', 'middle'), ...captions('The metal follows the large radius into the cavity,', 'the fibres run smoothly round the corner')],
      'Small fillet radius', 'Large fillet radius', 10, CH,
    ),
    view: 'Section, closed-die forging of a block',
    phase: u < 0.35 ? 'the dies press the stock' : u < 0.8 ? 'metal flows over the corner of the die' : u < 0.99 ? 'the rib cavities fill' : p < 0.9 ? 'dies closed' : 'the dies open',
    stages: [['Metal reaches the wall', 0.5], ['Cavities fill', 0.86], ['Dies open', 1]],
    hud: [['Defect', 'cold shut (lap) at the fillet'], ['Cause', 'metal does not follow a small radius'], ['Remedy', 'large fillet radii, preform, lubrication']],
  };
}

