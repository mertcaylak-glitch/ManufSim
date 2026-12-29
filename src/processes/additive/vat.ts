/**
 * Vat photopolymerization: a laser scans the free surface of a vat (SLA), or a projector exposes a whole layer through the
 * film at the bottom of a shallow vat (mask projection). The liquid is conserved in the section: its free surface never
 * rises as a flat level by itself, it runs over the dipped part, drains off as a dome and is levelled by the blade.
 */
import type { Pt } from '../../core/geometry2d';
import { fmt } from '../../core/format';
import { bisect, clamp, lerp, linspace } from '../../core/numeric';
import type { Fill, Shape } from '../../core/shapes';
import type { FrameProbe } from '../../core/types';
import { P, box, clipTo, dim, flow, group, inset, lead, line, poly, scaleBar, txt, vec } from '../../core/tech';
import { plotPanel, niceTicks } from '../plastics/panel';
import { clock, twice, type Clock } from './clock';
import { E, GLASS, H, P1, P2, UV, main, mm, ramp, sect, smooth, uvGlow, type AmDrawing } from './kit';
import { cureProfile, type DlpValues, type SlaValues } from './model';
import { ND, hatchCount, scanPath } from './scene';

const LIQ: Fill = 'rgb(226 178 74)';

// ───────────────────────────── SLA: motion ─────────────────────────────

/** Section of the vat (px): walls, liquid level at rest, part, drawn layer, width of the elevator arm. */
export const VAT = { x0: 44, x1: 440, bot: 350, level: 206, PL: 180, PR: 280, L: 9, dip: 30, arm: 9, blade: [96, 366] as [number, number] };

export type SlaPhase = 'dip' | 'rise' | 'sweep' | 'expose';
export interface SlaFrame extends Clock<SlaPhase> {
  /** Depth of the top of the finished part below the level at rest (px, positive = below), layers finished. */
  depth: number;
  /** Position of the blade (px), 1 while it is down on the surface. */
  blade: number;
  down: number;
  nd: number;
  offset: number;
  contour: number;
  hatches: number;
  spot: { x: number; y: number };
  /** Free surface of the liquid (px, from wall to wall). */
  surface: Pt[];
}

/** Area under the dome over the part: width × height × this factor (profile (1 − s²)^0.4). */
const dome = (s: number) => Math.max(0, 1 - s * s) ** 0.4;

/**
 * Height of the liquid relative to the level beside the part: negative over the dipped part, positive in dome and bow wave.
 * r = distance from the middle of the part (in the drawing |x − c|, in 3D the larger one of both directions).
 */
export function relief(f: { kind: SlaPhase; u: number; depth: number; blade: number; dir: 1 | -1 }): (x: number, r?: number) => number {
  const { PL, PR } = VAT;
  const c = (PL + PR) / 2;
  const R = (PR - PL) / 2;
  if (f.kind === 'dip') {
    // the liquid runs in from both edges; when the fronts have met, the hollow in the middle fills
    const D = f.depth;
    const run = ramp(f.u, 0.12, 0.6);
    const fill = smooth(ramp(f.u, 0.6, 1));
    return (x, r = Math.abs(x - c)) => {
      const s = (R - r) / R; // 0 at the edge, 1 in the middle
      if (s < 0 || D <= 0) return 0;
      const front = Math.max(1e-6, run);
      const film = s >= front ? 0 : (1 - s / front) ** (1 / 3);
      return -D * (1 - lerp(film, 1, fill));
    };
  }
  const drain = (u: number) => 11 * smooth(u / 0.5) * lerp(1, 0.55, ramp(u, 0.5, 1));
  if (f.kind === 'rise') {
    const h = drain(f.u);
    return (x, r = Math.abs(x - c)) => h * dome(r / R);
  }
  if (f.kind === 'sweep') {
    const h = drain(1);
    // what the blade has cut off runs ahead of it as a bow wave and falls back into the vat beyond the part
    const from = f.dir > 0 ? PL : PR;
    const done = clamp((f.blade - from) * f.dir, 0, 2 * R);
    let cut = 0;
    const n = 40;
    for (let i = 0; i < n; i++) cut += h * dome((((i + 0.5) / n) * done - R) / R) * (done / n);
    const past = ramp((f.blade - (f.dir > 0 ? PR : PL)) * f.dir, 0, 46);
    const Q = cut * (1 - past);
    const hw = Math.sqrt((2 * Q) / 5);
    return (x, r = Math.abs(x - c)) => {
      const ahead = (x - f.blade) * f.dir;
      if (ahead < 0) return 0;
      const top = r < R ? h * dome(r / R) : 0;
      return top + Math.max(0, hw - ahead / 5);
    };
  }
  return () => 0;
}

/** x of the elevator arm, which goes through the surface beside the part. */
export const ARM = 404;

/** Free surface such that the liquid keeps its area: the level beside the part follows from hollow, dome and arm. */
export function slaSurface(f: { kind: SlaPhase; u: number; depth: number; blade: number; dir: 1 | -1 }): Pt[] {
  const g = relief(f);
  const { x0, x1, PL, PR, level } = VAT;
  const xs = [...new Set([...linspace(x0, x1, 100), PL, PR, PL + 0.01, PR - 0.01, f.blade - 0.01, f.blade + 0.01])].filter((x) => x >= x0 && x <= x1).sort((a, b) => a - b);
  // area above the level at rest = 0 = ∫ (c + g) dx − arm that has gone in
  let add = 0;
  for (let i = 1; i < xs.length; i++) add += ((g(xs[i]) + g(xs[i - 1])) / 2) * (xs[i] - xs[i - 1]);
  const c = (VAT.arm * f.depth - add) / (x1 - x0 - VAT.arm);
  // nothing lies below the top of the part
  return xs.map((x) => P(x, x > PL && x < PR ? Math.min(level + f.depth, level - c - g(x)) : level - c - g(x)));
}

export function slaFrame(g: SlaValues, progress: number): SlaFrame {
  const c = clock(
    twice<SlaPhase>(
      [
        { name: 'Dip', kind: 'dip', share: 0.2, s: 0.4 * g.tL },
        { name: 'Rise', kind: 'rise', share: 0.13, s: 0.2 * g.tL },
        { name: 'Sweep', kind: 'sweep', share: 0.19, s: 0.4 * g.tL },
        { name: 'Expose', kind: 'expose', share: 0.48, s: g.tScan },
      ],
      g.n,
      'expose',
    ),
    progress,
  );
  const { L, dip, blade: [b0, b1] } = VAT;
  const { kind, u, layer } = c;
  const nd = Math.min(ND, hatchCount(g.a, g.h));
  const offset = layer === 1 ? g.a / nd / 2 : 0;
  const dir: 1 | -1 = layer === 0 ? 1 : -1;
  const [from, to] = dir > 0 ? [b0, b1] : [b1, b0];
  const depth = kind === 'dip' ? dip * smooth(u / 0.5) : kind === 'rise' ? lerp(dip, L, smooth(u / 0.55)) : L;
  const blade = kind === 'sweep' ? lerp(from, to, ramp(u, 0.12, 0.88)) : kind === 'expose' ? to : from;
  const down = kind === 'sweep' ? Math.min(ramp(u, 0, 0.12), 1 - ramp(u, 0.88, 1)) : 0;
  const scan = kind === 'expose' ? scanPath(g.a, nd, u, offset) : { contour: 0, hatches: 0, spot: { x: 0, y: g.a / 2 } };
  return { ...c, depth, blade, down, nd, offset, ...scan, surface: slaSurface({ kind, u, depth, blade, dir }) };
}

// ───────────────────────────── SLA: drawing ─────────────────────────────

/** Walls, bottom and liquid of a vat. */
const vatWalls = (x0: number, x1: number, top: number, bot: number, t = 8): Shape[] => [box(x0 - t, top, t, bot - top + t, 'die', E()), box(x1, top, t, bot - top + t, 'die', E()), box(x0, bot, x1 - x0, t, 'die2', E())];

/** Resin that stays liquid between two layers because the light does not reach deep enough. */
const loose = (x: number, y: number, w: number, h: number): Shape[] => [box(x, y, w, h, 'bg'), box(x, y, w, h, LIQ, { op: 0.45 })];

function slaMain(g: SlaValues, f: SlaFrame): Shape[] {
  const { x0, x1, bot, level, PL, PR, L } = VAT;
  const W = PR - PL;
  const top = level + f.depth; // top of the finished part
  const under = 78 + f.layer * L; // finished part above the platform
  const yPlat = top + under;
  const out: Shape[] = [];
  // elevator arm and platform, partly seen through the liquid
  out.push(box(ARM - VAT.arm / 2, 60, VAT.arm, yPlat + 9 - 60, 'steel', { cyl: 'y', ...E(0.9) }), box(150, yPlat, ARM + VAT.arm / 2 - 150, 9, 'die2', E()));
  for (let x = 162; x < 300; x += 14) out.push(box(x, yPlat, 6, 9, LIQ, { op: 0.8 }));
  // liquid
  out.push(poly([P(x0, bot), ...f.surface, P(x1, bot)], LIQ, { op: 0.45 }), line(f.surface, 'edge', 1.1));
  // part with its layers
  out.push(box(PL, top, W, under, 'work', E()));
  for (let y = top + L; y < yPlat - 1; y += L) out.push(line([P(PL, y), P(PR, y)], 'shade', 0.6, { op: 0.6 }));
  const cured = L * Math.min(1, g.Cd / g.dz);
  if (cured < L) for (let y = top + L; y < yPlat + 1; y += L) out.push(...loose(PL, y - L + cured, W, L - cured));
  if (f.kind === 'expose') {
    const t = W / f.nd;
    const w = Math.min(W, Math.floor(f.hatches + 0.5) * t + (f.offset > 0 && f.hatches >= 0.5 ? t / 2 : 0));
    if (f.contour >= 0.375) out.push(box(PR - t / 2, level, t / 2, cured, 'work', E(0.6)));
    if (f.contour >= 0.875) out.push(box(PL, level, t / 2, cured, 'work', E(0.6)));
    if (w > 0) out.push(box(PL, level, w, cured, 'work', E(0.7)));
  }
  out.push(...vatWalls(x0, x1, 176, bot));
  // blade
  const yb = level - 16 * (1 - f.down);
  out.push(...sect([P(f.blade - 4, yb - 30), P(f.blade + 4, yb - 30), P(f.blade + 4, yb - 5), P(f.blade, yb), P(f.blade - 4, yb - 5)], 'tool', P(f.blade, yb), 45, 4.2), box(f.blade - 10, yb - 42, 20, 13, 'frame', E()));
  if (f.kind === 'sweep' && f.down >= 1) {
    const d = f.layer === 0 ? 1 : -1;
    out.push(vec(P(f.blade - 19 * d, yb - 52), P(f.blade + 19 * d, yb - 52), 'velocity'));
  }
  if (f.kind === 'dip' || f.kind === 'rise') {
    const u = f.kind === 'dip' ? f.u / 0.5 : f.u / 0.55;
    const op = clamp(Math.min(u * 6, (1 - u) * 6), 0, 1);
    const [a, b] = f.kind === 'dip' ? [92, 124] : [124, 92];
    if (op > 0) out.push(group([vec(P(ARM + 14, a), P(ARM + 14, b), 'velocity')], { op }));
  }
  if (f.kind === 'dip' && f.u > 0.12) {
    // the liquid runs over the edges
    const op = clamp(Math.min((f.u - 0.12) * 8, (1 - f.u) * 5), 0, 1);
    const y = Math.min(level + f.depth - 5, level + 22);
    out.push(group([clipTo([P(x0, bot), ...f.surface.map((q) => P(q.x, q.y + 2)), P(x1, bot)], [-1, 1].flatMap((s) => flow([P(230 + s * 88, y), P(230 + s * 14, y)], f.u * 150, { gap: 22, len: 9, w: 1.3 })))], { op }));
  }
  // laser, scanning mirror
  const on = f.kind === 'expose';
  const op = on ? 1 : 0.18;
  out.push(box(16, 24, 100, 28, 'frame', E()), txt(66, 42, 'UV laser', 'middle'), line([P(116, 38), P(230, 38)], UV, 1.8, { op }));
  const spot = P(PL + (f.spot.x / g.a) * W, level);
  if (on) out.push(line([P(230, 38), spot], UV, 1.9), uvGlow(spot, 11));
  const tilt = on ? Math.atan2(spot.x - 230, spot.y - 38) / 2 : 0;
  const m = (r: number) => P(230 + r * Math.cos(Math.PI / 4 - tilt), 38 + r * Math.sin(Math.PI / 4 - tilt));
  out.push(line([m(-13), m(13)], 'edge', 3));
  out.push(
    lead(m(12), P(258, 34), 'Scanning mirror', 'start'),
    lead(P(ARM + 3, 74), P(ARM - 26, 60), 'Elevator', 'end'),
    lead(P(f.blade, yb - 42), P(clamp(f.blade, 84, 330), 128), 'Levelling blade', 'middle'),
    txt(230, top + 46, 'Part', 'middle'),
    lead(P(158, yPlat + 5), P(132, 330), 'Platform', 'end'),
    txt(x0 + 10, 300, 'Liquid resin', 'start'),
  );
  if (f.kind === 'expose' || f.kind === 'sweep') out.push(dim(P(PR + 4, level), P(PR + 4, level + L), -6, ''), txt(PR + 14, level + L + 14, `Δz ×${fmt(L / (g.dz * (W / g.a)), 2)}`, 'start', 'note'));
  return out;
}

/** Lines cured by the scanned Gaussian beam, in section and to scale (the same scale in both directions). */
function curedPanel(g: SlaValues, f: SlaFrame): Shape[] {
  const { x, y, w, h } = P1;
  const deep = Math.max(g.Cd, 1.5 * g.dz);
  const k = Math.min(178 / (3 * g.h + Math.max(g.Lw, 2 * g.W0)), 74 / deep);
  const ys = y + 66;
  const cx = x + 100;
  const at = (j: number) => cx + (j - 1.5) * g.h * k;
  const X0 = x + 1;
  const X1 = x + w - 52;
  const out: Shape[] = [box(X0, ys, X1 - X0, y + h - ys, LIQ, { op: 0.45 })];
  out.push(box(X0, ys + g.dz * k, X1 - X0, y + h - ys - g.dz * k, 'work', { op: 0.75 }), line([P(X0, ys + g.dz * k), P(X1, ys + g.dz * k)], 'edge', 0.9));
  const u = f.kind === 'expose' ? f.u * 4.4 - 0.2 : 0;
  for (let j = 0; j < 4; j++) {
    const s = clamp(u - j, 0, 1);
    if (s <= 0) continue;
    // the exposure of the passing beam builds up, the depth follows the working curve
    const Cd = g.Cd + g.Dp * Math.log(Math.max(1e-6, smooth(s)));
    if (Cd <= 0) continue;
    const half = g.W0 * Math.sqrt(Cd / (2 * g.Dp));
    out.push(poly(linspace(-half, half, 25).map((q) => P(at(j) + q * k, ys + Math.max(0, cureProfile({ ...g, Cd }, q)) * k)), 'work', E(0.9)));
  }
  out.push(line([P(X0, ys), P(X1, ys)], 'edge', 1));
  const j = Math.floor(u);
  if (f.kind === 'expose' && u > 0 && j < 4) {
    // intensity across the beam
    const s = u - j;
    const op = Math.min(1, s * 5, (1 - s) * 5);
    const R = g.W0 * k;
    out.push(group([poly([...linspace(-1.6, 1.6, 31).map((q) => P(at(j) + q * R, ys - 2 - 28 * Math.exp(-2 * q * q)))], UV, { op: 0.45 })], { op }));
  }
  const xr = X1 + 6;
  out.push(line([P(X1, ys + g.Cd * k), P(X1 + 4, ys + g.Cd * k)], 'ink', 0.9), line([P(X1, ys + g.dz * k), P(X1 + 4, ys + g.dz * k)], 'ink', 0.9));
  const yc = ys + g.Cd * k + 3.5;
  const yz = ys + g.dz * k + 3.5;
  const near = Math.abs(yc - yz) < 11;
  const mid = (yc + yz) / 2;
  out.push(txt(xr, near ? (yc > yz ? mid + 6 : mid - 6) : yc, 'C_d', 'start', 'note'), txt(xr, near ? (yc > yz ? mid - 6 : mid + 6) : yz, 'Δz', 'start', 'note'));
  // width of a line at the surface and distance of the lines, measured below them
  const yd = ys + deep * k + 9;
  const under = (a: number, b: number, t: string) => out.push(line([P(a, ys), P(a, yd + 3)], 'ink', 0.6, { op: 0.45 }), line([P(b, ys), P(b, yd + 3)], 'ink', 0.6, { op: 0.45 }), line([P(a, yd), P(b, yd)], 'ink', 1), txt((a + b) / 2, yd + 12, t, 'middle', 'note'));
  under(at(0), at(1), 'h');
  under(at(3) - (g.Lw / 2) * k, at(3) + (g.Lw / 2) * k, 'L_w');
  out.push(txt(x + 8, y + 29, 'layer below: solid', 'start', 'note'), ...scaleBar(x + w - 10, y + 30, k, 60));
  return inset(x, y, w, h, 'Cured lines across the scan, to scale', out);
}

const DEC = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 1e4, 2e4, 5e4, 1e5, 1e6, 1e7];
/** Ticks of a logarithmic axis between a and b. */
function logTicks(a: number, b: number): [number, string][] {
  const all = DEC.filter((v) => v >= a * 0.999 && v <= b * 1.001);
  const step = Math.ceil(all.length / 5);
  return all.filter((_v, i) => i % step === 0).map((v) => [Math.log10(v), fmt(v, 2)]);
}

function workingCurve(g: SlaValues, E1: number, live: [number, number], text: string): Shape[] {
  const { x, y, w, h } = P2;
  const a = g.Ec / 2;
  const b = Math.max(E1, g.Ec) * 4;
  const top = Math.max(g.Dp * Math.log(b / g.Ec), g.dz * 1.3);
  return plotPanel(x, y, w, h, 'Working curve C_d = D_p ln(E/E_c)', {
    x: [Math.log10(a), Math.log10(b)], y: [0, top], left: 40, xLabel: 'exposure E (mJ/cm², log)', yLabel: 'cure depth (mm)',
    xTicks: logTicks(a, b), yTicks: niceTicks(top, 3),
    hRef: [[g.dz, 'Δz', 'start']], vRef: [[Math.log10(g.Ec), 'E_c']],
    curves: [{ pts: [[Math.log10(g.Ec), 0], [Math.log10(b), g.Dp * Math.log(b / g.Ec)]] }],
    live: [{ at: [Math.log10(live[0]), live[1]], text, anchor: 'end', dx: -8, dy: -5 }],
  });
}

export function slaDrawing(g: SlaValues, progress: number): AmDrawing {
  const p = clamp(progress, 0, 1);
  const f = slaFrame(g, p);
  const PHASE: Record<SlaPhase, string> = { dip: 'part dips, liquid resin runs over it', rise: 'part rises to Δz below the level', sweep: 'blade levels the resin', expose: 'laser cures contour and hatches' };
  return {
    H,
    shapes: [main(slaMain(g, f)), ...curedPanel(g, f), ...workingCurve(g, g.Emax, [g.Emax, g.Cd], `C_d = ${mm(g.Cd)}`)],
    view: 'Section through the vat, stereolithography',
    scale: 'Schematic, layer thickness enlarged',
    phase: PHASE[f.kind],
    stages: f.stages,
    hud: [
      ['Layer', `${g.n + f.layer} of ${g.N}, Δz = ${mm(g.dz)}`],
      ['Exposure', `${fmt(g.Emax, 3)} mJ/cm²`],
      ['Overcure C_d − Δz', mm(g.Cd - g.dz)],
      ['Build time', `${fmt(g.t, 3)} min for ${g.N} layers`],
      ['Time in these two layers', `${fmt(f.tNow, 3)} of ${fmt(f.T, 3)} s`],
    ],
    probe: { conserving: false, front: f.tNow, gaps: f.down >= 1 ? { 'blade on the level at rest': 0 } : {}, rigid: { blade: 8 }, schematic: true },
  };
}

// ───────────────────────────── DLP: motion ─────────────────────────────

/** Shallow vat above the projector: film at the bottom, part hangs from the platform; `level` is the level at the start. */
export const TANK = { x0: 86, x1: 398, film: 262, level: 212, PL: 192, PR: 292, L: 10, lift: 24, flex: 12 };

export type DlpPhase = 'expose' | 'peel' | 'lower';
export interface DlpFrame extends Clock<DlpPhase> {
  /** Bottom of the finished part above the film at rest (px); finished layers since the start. */
  gap: number;
  done: number;
  /** Cured depth from the film (mm) while light is on. */
  cured: number;
  /** Film: height (px) at the part and half width of the contact (px); 0 = flat. */
  flex: number;
  contact: number;
  /** Liquid level (px). */
  level: number;
}

const PEEL = 0.56;

export function dlpFrame(g: DlpValues, progress: number): DlpFrame {
  const c = clock(
    twice<DlpPhase>(
      [
        { name: 'Expose', kind: 'expose', share: 0.4, s: g.tExp },
        { name: 'Peel', kind: 'peel', share: 0.34, s: 0.6 * g.tL },
        { name: 'Lower', kind: 'lower', share: 0.26, s: 0.4 * g.tL },
      ],
      g.n,
      'expose',
    ),
    progress,
  );
  const { L, lift, flex: F, PL, PR, x0, x1, level, film } = TANK;
  const { kind, u, layer } = c;
  const R = (PR - PL) / 2;
  let up = 0; // rise of the platform within this layer
  let flex = 0;
  let contact = 0;
  if (kind === 'peel') {
    up = u < PEEL ? F * smooth(u / PEEL) : lerp(F, lift, smooth((u - PEEL) / (1 - PEEL)));
    if (u < PEEL) {
      flex = up;
      contact = R * Math.sqrt(1 - ramp(u, 0.12, PEEL) ** 2);
    } else flex = F * (1 - smooth((u - PEEL) / 0.24));
  } else if (kind === 'lower') up = lerp(lift, L, smooth(u));
  // a cured layer belongs to the part from the end of its exposure
  const done = layer + (kind === 'expose' ? 0 : 1);
  const gap = kind === 'expose' ? L : up;
  const cured = kind === 'expose' ? Math.max(0, g.Dp * Math.log(Math.max(1e-9, (g.I * u * g.tExp) / g.Ec))) : 0;
  // the liquid keeps its area except for the layers that have been cured from it: what the lifted part no longer
  // displaces lowers the level, the space under the flexed film raises it
  const under = kind === 'expose' ? 0 : filmArea(flex, contact);
  const at = (y: number) => (x1 - x0) * (film - y) - (PR - PL) * Math.max(0, film - gap - y) - under;
  const rest = (x1 - x0 - PR + PL) * (film - level) + (PR - PL) * L * (1 - done);
  const y = bisect((q) => at(q) - rest, level - 40, film - 6);
  return { ...c, gap, done, cured, flex, contact, level: y };
}

/** Area under the lifted film: trapezoid between the clamped edges and the contact. */
export const filmArea = (flex: number, contact: number) => (flex * (TANK.x1 - TANK.x0 + 2 * contact)) / 2;

// ───────────────────────────── DLP: drawing ─────────────────────────────

function dlpMain(g: DlpValues, f: DlpFrame, p: number): Shape[] {
  const { x0, x1, film, PL, PR, L } = TANK;
  const W = PR - PL;
  const cx = (PL + PR) / 2;
  const bottom = film - f.gap;
  const out: Shape[] = [];
  const filmPts = [P(x0, film), P(cx - f.contact, film - f.flex), P(cx + f.contact, film - f.flex), P(x1, film)];
  // light from the projector
  const op = f.kind === 'expose' ? Math.min(1, f.u * 14, (1 - f.u) * 14) : 0;
  if (op > 0) out.push(group([poly([P(cx - 5, 326), P(cx + 5, 326), P(PR, film), P(PL, film)], UV, { op: 0.3 })], { op }));
  // liquid between the walls, above the film
  out.push(poly([P(x0, f.level), P(x1, f.level), ...[...filmPts].reverse()], LIQ, { op: 0.45 }), line([P(x0, f.level), P(x1, f.level)], 'edge', 1.1));
  // part hanging from the platform
  const under = 74 + f.done * L;
  const yPlat = bottom - under;
  out.push(box(PL, yPlat, W, under, 'work', E()));
  for (let y = bottom - L; y > yPlat + 1; y -= L) out.push(line([P(PL, y), P(PR, y)], 'shade', 0.6, { op: 0.6 }));
  const cured = L * Math.min(1, g.Cd / g.dz);
  if (cured < L) for (let y = bottom; y > yPlat + L - 1; y -= L) out.push(...loose(PL, y - L, W, L - cured));
  if (f.cured > 0) {
    const t = Math.min(1, f.cured / g.dz) * L;
    out.push(box(PL, film - t, W, t, 'work', E(0.8)));
  }
  out.push(box(PL - 34, yPlat - 14, W + 68, 14, 'die2', E()), box(cx - 11, -20, 22, yPlat - 14 + 20, 'steel', { cyl: 'y', ...E(0.9) }));
  // vat, film, glass
  out.push(box(x0 - 9, 196, 9, film - 196 + 4, 'die', E()), box(x1, 196, 9, film - 196 + 4, 'die', E()));
  out.push(box(x0 - 9, film + 4, x1 - x0 + 18, 8, GLASS, E(0.8)), line(filmPts, 'accent', 2.6));
  // projector: light source, mirror array, lens
  out.push(box(cx - 60, 338, 120, 40, 'frame', E()), box(cx - 16, 326, 32, 12, 'frame', E()), box(cx - 13, 322, 26, 5, GLASS, E(0.8)));
  if (f.kind === 'peel' || f.kind === 'lower') {
    const o = clamp(Math.min(f.u * 8, (1 - f.u) * 8), 0, 1);
    const [a, b] = f.kind === 'peel' ? [96, 64] : [64, 96];
    out.push(group([vec(P(cx + 24, a), P(cx + 24, b), 'velocity')], { op: o }));
    // liquid runs under the lifted part and is pressed out again
    const go = f.kind === 'peel' ? ramp(f.u, 0.3, 0.8) : 1;
    const y = film - Math.max(5, f.gap * 0.45);
    const s = f.kind === 'peel' ? 1 : -1;
    out.push(group([clipTo([P(x0, f.level), P(x1, f.level), ...[...filmPts].reverse()], [-1, 1].flatMap((q) => flow(s > 0 ? [P(cx + q * 82, y), P(cx + q * 14, y)] : [P(cx + q * 14, y), P(cx + q * 82, y)], p * 900, { gap: 24, len: 9, w: 1.3 })))], { op: o * go }));
  }
  out.push(
    lead(P(PR + 28, yPlat - 8), P(x1 + 4, clamp(yPlat - 16, 60, 130)), 'Platform', 'start'),
    txt(cx, bottom - 44, 'Part', 'middle'),
    txt(x0 + 12, film - 14, 'Liquid resin', 'start'),
    lead(P(x1 - 26, film - (f.flex * 26) / Math.max(1, x1 - cx - f.contact)), P(x1 - 14, 300), 'Transparent film', 'middle'),
    lead(P(x0 + 4, film + 9), P(x0 - 6, 300), 'Glass', 'middle'),
    lead(P(cx - 56, 352), P(cx - 84, 344), 'Projector', 'end'),
  );
  if (f.kind === 'expose') out.push(dim(P(PR + 4, film - L), P(PR + 4, film), -6, ''), txt(PR + 14, film - L - 4, `Δz ×${fmt(L / (g.dz * (W / g.a)), 2)}`, 'start', 'note'));
  return out;
}

/** The mask: the pixels of the whole layer are lit at the same time. */
function maskPanel(g: DlpValues, f: DlpFrame): Shape[] {
  const { x, y, w, h } = P1;
  const n = 14;
  const S = 118;
  const q = S / n;
  const X = x + 16;
  const Y = y + 34;
  const lit = f.kind === 'expose' ? Math.min(1, f.u * 14, (1 - f.u) * 14) : 0;
  const solid = f.kind === 'expose' ? clamp(f.cured / g.dz, 0, 1) : f.kind === 'peel' ? 1 - ramp(f.u, 0.3, 0.9) : 0; // lifted away with the part
  const out: Shape[] = [box(X, Y, S, S, '#1b2130', E(0.7))];
  const px: Shape[] = [];
  for (let i = 2; i < n - 2; i++) for (let j = 2; j < n - 2; j++) px.push(box(X + i * q + 0.4, Y + j * q + 0.4, q - 0.8, q - 0.8, UV));
  out.push(box(X + 2 * q, Y + 2 * q, S - 4 * q, S - 4 * q, 'work', { op: solid * 0.9 }), group(px, { op: 0.16 + 0.84 * lit }));
  const tx = X + S + 14;
  out.push(
    txt(tx, y + 44, `part a = ${mm(g.a)}`, 'start', 'note'),
    txt(tx, y + 64, 'all pixels lit', 'start', 'note'),
    txt(tx, y + 77, 'at the same time', 'start', 'note'),
    txt(tx, y + 98, `t_exp = ${fmt(g.tExp, 3)} s`, 'start'),
    txt(tx, y + 112, 'for any area', 'start', 'note'),
    txt(tx, y + 136, f.kind === 'expose' ? 'light on' : 'light off', 'start', 'note'),
  );
  return inset(x, y, w, h, 'Image of the layer on the film', out);
}

/** Cure depth during the exposure: D_p ln(I t / E_c). */
function depthPanel(g: DlpValues, f: DlpFrame): Shape[] {
  const { x, y, w, h } = P2;
  const t0 = g.Ec / g.I;
  const t1 = g.tExp * 1.35;
  const at = (t: number) => (t <= t0 ? 0 : g.Dp * Math.log(t / t0));
  const top = Math.max(at(t1), g.dz * 1.3) * 1.08;
  const t = f.kind === 'expose' ? f.u * g.tExp : g.tExp;
  return plotPanel(x, y, w, h, 'Cure depth C_d = D_p ln(I t / E_c)', {
    x: [0, t1], y: [0, top], left: 40, xLabel: 'exposure time t (s)', yLabel: 'cure depth (mm)',
    xTicks: niceTicks(t1, 4), yTicks: niceTicks(top, 3),
    hRef: [[g.dz, 'layer Δz', 'start']],
    curves: [{ pts: [[0, 0], ...linspace(t0, t1, 50).map((q): [number, number] => [q, at(q)])] }],
    live: [{ at: [t, at(t)] }],
  }, [txt(x + w - 10, y + 28, `C_d = ${fmt(at(t), 2)} mm`, 'end')]);
}

export function dlpDrawing(g: DlpValues, progress: number): AmDrawing {
  const p = clamp(progress, 0, 1);
  const f = dlpFrame(g, p);
  const PHASE: Record<DlpPhase, string> = { expose: 'the image of the layer cures the resin on the film', peel: 'the platform pulls the layer off the film', lower: 'the platform goes down to Δz above the film' };
  return {
    H,
    shapes: [main(dlpMain(g, f, p)), ...maskPanel(g, f), ...depthPanel(g, f)],
    view: 'Section through the vat, exposure from below',
    scale: 'Schematic, layer thickness enlarged',
    phase: PHASE[f.kind],
    stages: f.stages,
    hud: [
      ['Layer', `${g.n + f.layer} of ${g.N}, Δz = ${mm(g.dz)}`],
      ['Exposure needed', `${fmt(g.E0, 3)} mJ/cm² in ${fmt(g.tExp, 3)} s`],
      ['Build time', `${fmt(g.t, 3)} min for ${g.N} layers`],
      ['Time in these two layers', `${fmt(f.tNow, 3)} of ${fmt(f.T, 3)} s`],
    ],
    probe: dlpProbe(f),
  };
}

function dlpProbe(f: DlpFrame): FrameProbe {
  return { conserving: false, front: f.tNow, gaps: f.contact > 0 ? { 'film on the layer': f.gap - f.flex } : {}, rigid: { platform: TANK.PR - TANK.PL + 68 }, schematic: true };
}
