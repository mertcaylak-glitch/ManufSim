/**
 * Directed energy deposition: a coaxial nozzle blows powder into the melt pool of a laser. The main view is a section along
 * the beads at mid-depth: the bead in this plane, the beads behind it, one step up, the next layer in reverse order.
 */
import type { Pt } from '../../core/geometry2d';
import { fmt } from '../../core/format';
import { clamp, lerp, linspace } from '../../core/numeric';
import type { Fill, Shape } from '../../core/shapes';
import { P, box, circ, dim, flow, group, hash, inset, lead, line, mod, poly, scaleBar, txt, vec } from '../../core/tech';
import { plotPanel, niceTicks } from '../plastics/panel';
import { clock, type Clock, type StageDef } from './clock';
import { E, H, LASER, P1, P2, glow, main, mm, ramp, sect, smooth, type AmDrawing } from './kit';
import type { DedValues } from './model';

/** Part in the section (px), height of the top of layer n − 1, distance of the nozzle from the surface. */
export const DED = { PL: 122, PR: 352, y: 238, stand: 50 };

export type DedPhase = 'bead' | 'behind' | 'step';
export interface DedFrame extends Clock<DedPhase> {
  /** Middle of the nozzle (px), direction of travel, height of the nozzle in layers. */
  x: number;
  dir: 1 | -1;
  up: number;
  /** Beads (float) finished behind the plane in this layer, of `nb` drawn ones. */
  behind: number;
  nb: number;
  /** Time with powder and laser on, s. */
  tOn: number;
}

/** Drawn height of a layer: to scale with the part unless that is too thin or too thick to see. */
export const dedLayer = (g: DedValues) => clamp(g.dz * ((DED.PR - DED.PL) / g.a), 4, 26);

/** `beads` = passes drawn behind the plane (even): 2 stand for all of them in the drawing, the 3D view shows more. */
export function dedFrame(g: DedValues, progress: number, beads = 2): DedFrame {
  const tb = g.a / g.vs;
  const nb = g.a / g.w >= 3 ? beads : 0;
  const rest = Math.max(0, g.tScan / 2 - tb);
  const pass = (layer: 0 | 1): StageDef<DedPhase>[] => (nb ? [{ name: 'Beads behind', kind: 'behind', layer, share: 0.19, s: rest }] : []);
  const defs: StageDef<DedPhase>[] = [
    { name: `Bead, layer ${g.n}`, kind: 'bead', layer: 0, share: 0.27, s: tb },
    ...pass(0),
    { name: 'Step up', kind: 'step', layer: 1, share: 0.08, s: g.tL },
    ...pass(1),
    { name: `Bead, layer ${g.n + 1}`, kind: 'bead', layer: 1, share: 0.27, s: tb },
  ];
  const c = clock(defs, progress);
  const { PL, PR } = DED;
  const tOn = defs.slice(0, c.i).reduce((s, d) => s + (d.kind === 'step' ? 0 : d.s), 0) + (c.kind === 'step' ? 0 : c.u * defs[c.i].s);
  const base = { ...c, nb, tOn, up: c.layer, behind: c.layer === 0 ? (c.kind === 'bead' ? 0 : nb) : 0 };
  if (c.kind === 'bead') return c.layer === 0 ? { ...base, x: lerp(PL, PR, c.u), dir: 1 } : { ...base, x: lerp(PR, PL, c.u), dir: -1, behind: nb };
  if (c.kind === 'step') return { ...base, x: PR, dir: -1, up: smooth(c.u) };
  // two passes: there and back
  const q = c.u * nb;
  const back = Math.min(nb - 1, Math.floor(q));
  const w = q - back;
  return { ...base, behind: q, x: back % 2 === 0 ? lerp(PR, PL, w) : lerp(PL, PR, w), dir: back % 2 === 0 ? -1 : 1 };
}

export const RISE = 20;
/** Height (0..1) of a bead at the distance s behind its front: the pool rises to the full height. */
export const nose = (s: number) => (s <= 0 ? 0 : s >= RISE ? 1 : Math.sqrt(1 - (1 - s / RISE) ** 2));

/** Bead laid from x0 to the front x1 on the surface y. */
function beadBody(x0: number, x1: number, y: number, t: number): Pt[] {
  const d = Math.sign(x1 - x0) || 1;
  const len = Math.abs(x1 - x0);
  const pts = linspace(0, Math.min(RISE, len), 14).map((s) => P(x1 - d * s, y - t * nose(s) * Math.min(1, len / 6)));
  return [P(x1, y), ...pts, P(x0, y - t * Math.min(1, len / 6)), P(x0, y)];
}

function dedMain(g: DedValues, f: DedFrame, p: number): Shape[] {
  const { PL, PR, y, stand } = DED;
  const t = dedLayer(g);
  const out: Shape[] = [];
  const sub = 342;
  const plane = f.kind === 'bead';
  const on = f.kind !== 'step';
  const top = y - f.layer * t; // surface on which the present bead is laid
  const seen = f.kind === 'behind' && f.layer === 0 ? y - t : top; // behind the plane the bead in the plane hides it
  const BACK: Fill = 'rgb(120 132 150)';
  // behind the plane: the finished beads of this layer look over the edge of the section
  if (f.layer === 1 && f.behind > 0) {
    const body = f.behind >= 1 ? [P(PL, y - t), P(PL, y - 2 * t), P(PR, y - 2 * t), P(PR, y - t)] : beadBody(PR, f.x, y - t, t);
    out.push(poly(body, 'work', E(0.7)), poly(body, BACK, { op: 0.4 }));
  }
  const op = on ? Math.min(1, f.u * 30) : 0;
  const pool = (yy: number): Shape => {
    const d = f.dir;
    const len = 26;
    return group([poly([...linspace(0, len, 14).map((s) => P(f.x + d * (6 - s), yy - t * nose(s - 6 < 0 ? 0 : s - 6))), ...linspace(len, 0, 14).map((s) => P(f.x + d * (6 - s), yy + 6.5 * Math.sin((Math.PI * s) / len)))], 'melt'), glow(P(f.x - d * 3, yy - t * 0.4), 15)], { op });
  };
  if (f.kind === 'behind') out.push(pool(top));
  // substrate and part, cut at mid-depth
  out.push(box(56, sub, 366, 22, 'die2', E()), box(PL, y, PR - PL, sub - y, 'work', E()));
  for (let yy = y + t; yy < sub - 1; yy += t) out.push(line([P(PL, yy), P(PR, yy)], 'shade', 0.6, { op: 0.6 }));
  const body = (L: 0 | 1, full: boolean) => out.push(poly(full ? [P(PL, y - L * t), P(PL, y - (L + 1) * t), P(PR, y - (L + 1) * t), P(PR, y - L * t)] : beadBody(L === 0 ? PL : PR, f.x, y - L * t, t), 'work', E(0.9)));
  body(0, !(plane && f.layer === 0));
  if (plane && f.layer === 1) body(1, false);
  if (plane) {
    // the bead is still hot behind the pool
    const L = Math.min(80, Math.abs(f.x - (f.layer === 0 ? PL : PR)));
    const [xa, xb] = f.dir > 0 ? [f.x - L, f.x - 14] : [f.x + 14, f.x + L];
    if (xb > xa) out.push(box(xa, top - t, xb - xa, t, { g: 'lin', a: P(f.x - f.dir * 14, 0), b: P(f.x - f.dir * 80, 0), stops: [[0, '#f0702c', 0.75], [1, '#f0702c', 0]] }));
    out.push(pool(top));
  }
  // nozzle: follows the surface at a constant distance
  const yn = y - f.up * t - stand;
  const xc = f.x;
  const X = (d: number) => xc + d;
  if (on) {
    out.push(group([poly([P(X(-7), yn - 104), P(X(7), yn - 104), P(X(2.4), seen - 1), P(X(-2.4), seen - 1)], LASER, { op: 0.55 })], { op }));
    // powder: the share η reaches the pool, the rest hits beside it and bounces off
    const dots: Shape[] = [];
    const n = 44;
    for (let i = 0; i < n; i++) {
      const u = mod(p * 34 + i / n, 1);
      const s = i % 2 ? 1 : -1;
      const hit = (i + 0.5) / n < g.eta;
      const k = mod(i * 0.618, 1);
      const x0 = X(s * (13 + 4 * k));
      const x1 = hit ? X((k - 0.5) * 12) : X(-s * (9 + 13 * k));
      const q = P(lerp(x0, x1, Math.min(1, u / 0.62)), lerp(yn, seen, Math.min(1, u / 0.62)));
      if (u < 0.62) dots.push(circ(q, 1.25, 'edge'));
      else if (!hit) {
        const r = (u - 0.62) / 0.38;
        dots.push(circ(P(x1 - s * 26 * r * (0.6 + hash(i)), seen - 34 * r * (1 - r) - 2), 1.25, 'edge', { op: 1 - r }));
      }
    }
    out.push(group(dots, { op }));
    for (const s of [-1, 1]) out.push(...flow([P(X(s * 30), yn - 4), P(X(s * 22), seen - 6)], p * 500, { gap: 16, len: 6, w: 1, stroke: 'gas', op: 0.8 }));
  }
  for (const s of [-1, 1]) {
    out.push(...sect([P(X(s * 8), yn), P(X(s * 12), yn), P(X(s * 20), yn - 60), P(X(s * 20), yn - 92), P(X(s * 10), yn - 92)], 'copper', P(xc, yn), 45, 4.5));
    out.push(...sect([P(X(s * 17), yn), P(X(s * 24), yn), P(X(s * 40), yn - 58), P(X(s * 40), yn - 92), P(X(s * 26), yn - 92), P(X(s * 26), yn - 60)], 'copper', P(xc, yn), -45, 4.5));
    out.push(poly([P(X(s * 12), yn), P(X(s * 17), yn), P(X(s * 26), yn - 60), P(X(s * 26), yn - 92), P(X(s * 20), yn - 92), P(X(s * 20), yn - 60)], 'powder', { op: on ? 0.9 : 0.5 }));
    out.push(line([P(X(s * 23), yn - 92), P(X(s * 23), yn - 106), P(X(s * 34), yn - 118)], 'frame', 6), line([P(X(s * 23), yn - 92), P(X(s * 23), yn - 106), P(X(s * 34), yn - 118)], 'edge', 0.8, { op: 0.6 }));
  }
  const right = Math.min(xc + 58, 404);
  out.push(
    lead(P(X(4), yn - 100), P(Math.min(xc + 12, 380), yn - 126), 'Laser beam', 'start'),
    lead(P(X(-34), yn - 116), P(xc - 48, yn - 122), 'Powder', 'end'),
    lead(P(X(28), yn - 2), P(right, yn + 10), 'Shield gas', 'start'),
    lead(P(X(-34), yn - 58), P(xc - 54, yn - 60), 'Nozzle', 'end'),
    txt((PL + PR) / 2, y + 50, 'Part, cut at mid-depth', 'middle'),
    lead(P(80, sub + 10), P(72, sub - 14), 'Substrate', 'middle'),
  );
  const op2 = Math.min(1, f.u * 10, (1 - f.u) * 10);
  if (on) out.push(group([vec(P(xc + (f.dir > 0 ? 48 : -48), yn - 30), P(xc + (f.dir > 0 ? 82 : -82), yn - 30), 'velocity')], { op: op2 }));
  else out.push(group([vec(P(xc + 54, yn - 20), P(xc + 54, yn - 46), 'velocity')], { op: op2 }));
  const true1 = Math.abs(t - g.dz * ((PR - PL) / g.a)) < 1e-6;
  if (true1) out.push(...scaleBar(470, 332, (PR - PL) / g.a, 60));
  return out;
}

/** Cross-section of the layer after beads of the heights `s`: parabolas 1.5 w wide with the area w Δz, added up. */
export const beadSum = (x: number, w: number, s: readonly number[]) => s.reduce((h, k, i) => h + k * Math.max(0, 1 - ((x - (i + 0.5) * w) / (0.75 * w)) ** 2), 0);

const BEADS = 4;
/** Share of each drawn bead that is there in layer n and n + 1; bead 1 lies in the plane of the main view, bead 0 in front of it. */
export function dedBeads(f: DedFrame): [number[], number[]] {
  const pass = (u: number) => smooth(ramp(u, 0.42, 0.58)); // the nozzle goes through the section at mid-length
  const a = [1, 0, 0, 0];
  const b = [0, 0, 0, 0];
  const q = (i: number, n: number) => (f.nb ? pass(clamp(n - i, 0, 1)) : 0);
  a[1] = f.layer === 0 && f.kind === 'bead' ? pass(f.u) : 1;
  const bh = f.layer === 0 ? f.behind : f.nb;
  a[2] = q(0, bh);
  a[3] = q(1, bh);
  if (f.layer === 1) {
    b[3] = q(0, f.behind);
    b[2] = q(1, f.behind);
    b[1] = f.kind === 'bead' ? pass(f.u) : 0;
  }
  return [a, b];
}

function beadPanel(g: DedValues, f: DedFrame): Shape[] {
  const { x, y, w, h } = P1;
  const k = Math.min(168 / (BEADS * g.w), 40 / g.dz);
  const x0 = x + (w - BEADS * g.w * k) / 2 - 14;
  const base = y + h - 34;
  const [a, b] = dedBeads(f);
  const xs = linspace(-0.25 * g.w, (BEADS + 0.25) * g.w, 121);
  const Y1 = (q: number) => base - beadSum(q, g.w, a) * g.dz * k;
  const Y2 = (q: number) => Y1(q) - beadSum(q, g.w, b) * g.dz * k;
  const X = (q: number) => x0 + q * k;
  const out: Shape[] = [box(X(xs[0]) - 10, base, (xs[120] - xs[0]) * k + 20, 60, 'work', E(0.9))];
  out.push(poly([P(X(xs[0]), base), ...xs.map((q) => P(X(q), Y1(q))), P(X(xs[120]), base)], 'work', E(0.9)));
  if (b.some((s) => s > 0)) out.push(poly([...xs.map((q) => P(X(q), Y2(q))), ...[...xs].reverse().map((q) => P(X(q), Y1(q)))], 'work', E(0.9)));
  // laser over the bead that is being laid
  const q = f.kind === 'step' ? -1 : f.kind === 'bead' ? 1 : f.layer === 0 ? 2 + Math.min(1, Math.floor(f.behind)) : 3 - Math.min(1, Math.floor(f.behind));
  if (q >= 0) {
    const s = f.kind === 'bead' ? f.u : f.behind - Math.floor(Math.min(f.behind, f.nb - 1e-9));
    const op = Math.min(1, Math.max(0, 1 - Math.abs(s - 0.5) / 0.22) * 2);
    const c = P(X((q + 0.5) * g.w), Y2((q + 0.5) * g.w));
    if (op > 0) out.push(group([poly([P(c.x - 6, y + 20), P(c.x + 6, y + 20), P(c.x + 2.5, c.y), P(c.x - 2.5, c.y)], LASER, { op: 0.5 }), glow(c, 11)], { op }));
  }
  out.push(line([P(X(1.5 * g.w), y + 22), P(X(1.5 * g.w), base + 18)], 'muted', 0.8, { dash: '6 3 1 3' }), txt(X(1.5 * g.w), base + 28, 'main view', 'middle', 'note'));
  out.push(dim(P(X(0.5 * g.w), base + 2), P(X(1.5 * g.w), base + 2), -9, ''), txt(X(1.5 * g.w) + 6, base + 14, `w = ${mm(g.w)}`, 'start', 'note'));
  out.push(dim(P(X(xs[120]) + 12, base - g.dz * k), P(X(xs[120]) + 12, base), -6, ''), txt(x + w - 6, base + 14, `Δz = ${mm(g.dz)}`, 'end', 'note'));
  return inset(x, y, w, h, 'Section across the beads, to scale', out);
}

function massPanel(g: DedValues, f: DedFrame): Shape[] {
  const { x, y, w, h } = P2;
  const T = f.T;
  const tb = g.a / g.vs;
  const half = f.nb ? Math.max(tb, g.tScan / 2) : tb;
  const m = g.mdot / 60;
  const pts = (k: number): [number, number][] => [[0, 0], [half, k * m * half], [half + g.tL, k * m * half], [T, 2 * k * m * half]];
  const top = 2 * m * half * 1.12;
  return plotPanel(x, y, w, h, 'Powder blown in and powder caught', {
    x: [0, T], y: [0, top], left: 40, xLabel: 'time (s)', yLabel: 'mass (g)',
    xTicks: niceTicks(T, 4), yTicks: niceTicks(top, 3),
    curves: [{ pts: pts(1), color: 'muted' }, { pts: pts(g.eta) }],
    live: [{ at: [f.tNow, m * f.tOn] }, { at: [f.tNow, g.eta * m * f.tOn] }],
  }, [line([P(x + 48, y + 42), P(x + 62, y + 42)], 'muted', 1.7), txt(x + 66, y + 45.5, 'blown in', 'start', 'note'), line([P(x + 48, y + 56), P(x + 62, y + 56)], 'velocity', 1.7), txt(x + 66, y + 59.5, `caught, η = ${fmt(g.eta * 100, 3)} %`, 'start', 'note')]);
}

export function dedDrawing(g: DedValues, progress: number): AmDrawing {
  const p = clamp(progress, 0, 1);
  const f = dedFrame(g, p);
  const PHASE: Record<DedPhase, string> = { bead: 'the bead in the section plane', behind: 'the other beads, behind the plane', step: 'the nozzle rises by Δz' };
  return {
    H,
    shapes: [main(dedMain(g, f, p)), ...beadPanel(g, f), ...massPanel(g, f)],
    view: 'Section along the beads, directed energy deposition',
    scale: 'Part to scale, nozzle schematic',
    phase: PHASE[f.kind],
    stages: f.stages,
    hud: [
      ['Layer', `${g.n + f.layer} of ${g.N}, Δz = ${mm(g.dz)}`],
      ['Build rate V̇ = η ṁ / ρ', `${fmt(g.Vdot, 3)} mm³/s = ${fmt(g.Vdot * 3.6, 3)} cm³/h`],
      ['Powder for the part', `${fmt(g.mFed, 3)} g for ${fmt(g.mPart, 3)} g`],
      ['Build time', `${fmt(g.t, 3)} min for ${g.N} layers`],
      ['Time in these two half layers', `${fmt(f.tNow, 3)} of ${fmt(f.T, 3)} s`],
    ],
    probe: { conserving: false, front: f.tNow, gaps: {}, rigid: { nozzle: 80 }, schematic: true },
  };
}
