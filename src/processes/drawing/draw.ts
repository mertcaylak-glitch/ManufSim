/**
 * Technical drawing of the wire, rod and tube drawing variants. Sections and motion come from scene.ts (tested), the
 * material grid in solid stock follows the spherical velocity field, stresses and forces come from the solved pass.
 */
import { strainColor } from '../../core/colormap';
import { coneFlow } from '../../core/flowField';
import { fmt, fmtScaled, scaleForce, scalePower } from '../../core/format';
import type { Pt } from '../../core/geometry2d';
import { markerXs } from '../../core/kinematics';
import { DEG, clamp, lerp } from '../../core/numeric';
import type { Fill, Scene, Shape } from '../../core/shapes';
import { P, axis, box, circ, clipTo, dim, inset, lead, line, poly, roll, rotArrow, scaleBar, txt, vec } from '../../core/tech';
import type { DrawParams, DrawProcessType, DrawSolution, PassResult } from './index';
import { LAYOUT, T_BREAK, T_LOAD, dieProfile, passFrame, passScene, productPieces, productRadius, strainAt, tandemFrame, tandemScene, type DieProfile, type PassFrame, type PassScene, type Station } from './scene';

export const W = 760;
const CY = 246;

export interface DrawOpts {
  strain: boolean;
  eMax: number;
}

const eCol = (o: DrawOpts, e: number): Fill => strainColor(e, o.eMax) as Fill;

const edge = (w = 1.1) => ({ stroke: 'edge' as const, w });

// ───────────────────────────── panels ─────────────────────────────

/** Make-up of the drawing stress against the flow stress of the product (the drawability check). */
function limitPanel(x: number, y: number, w: number, h: number, p: DrawParams, sol: DrawSolution): Shape[] {
  const model = p.model ?? 'slab';
  const extra = Math.max(0, sol.sigmaD - sol.sigmaIdeal);
  const parts: [string, number, Fill][] = [['ideal work Ȳ·ln(A₀/A_f)', sol.sigmaIdeal, 'velocity']];
  // the slab formula with the mean flow stress falls below the ideal work for very large reductions
  if (sol.sigmaD < sol.sigmaIdeal - 1e-6) parts[0] = ['ideal + friction (slab formula)', sol.sigmaD, 'velocity'];
  else if (model === 'slab') parts.push(['die friction', extra, 'heat']);
  else if (model === 'work_factor') parts.push(['friction + redundant', extra, 'heat']);
  else if (model === 'efficiency') parts.push(['die friction', sol.sigmaD * ((p.friction ?? 0) / 100), 'heat'], ['redundant shear', sol.sigmaIdeal * ((p.redundant ?? 0) / 100), 'glue']);
  else if (model !== 'ideal') parts.push(['die friction', Math.min(extra, sol.sigmaFricOnly), 'heat'], ['redundant shear', Math.max(0, extra - sol.sigmaFricOnly), 'glue']);
  const k = (w - 24) / (Math.max(sol.YfExit, sol.sigmaD) * 1.04);
  const out: Shape[] = [];
  let cx = x + 12;
  parts.forEach(([name, v, c], i) => {
    out.push(box(cx, y + 25, Math.max(0.5, v * k), 15, c, { stroke: 'edge', w: 0.8, op: 0.85 }));
    cx += v * k;
    out.push(box(x + 12, y + 54 + i * 15, 8, 8, c, { stroke: 'edge', w: 0.6, op: 0.85 }), txt(x + 26, y + 61.5 + i * 15, name, 'start', 'note'), txt(x + w - 12, y + 61.5 + i * 15, `${fmt(v, 3)} MPa`, 'end'));
  });
  const xY = x + 12 + sol.YfExit * k;
  const ok = sol.sigmaD < sol.YfExit;
  if (ok) out.push(box(cx, y + 25, Math.max(0, xY - cx), 15, 'none', { stroke: 'edge', w: 0.8, dash: '3 3' }));
  out.push(line([P(xY, y + 21), P(xY, y + 44)], 'force', 1.8));
  out.push(txt(x + 12, y + h - 9, ok ? `Margin Y_f − σ_d = ${fmt(sol.YfExit - sol.sigmaD, 3)} MPa` : 'σ_d ≥ Y_f: the exit yields, then breaks', 'start', ok ? undefined : 'title'));
  return inset(x, y, w, h, `σ_d = ${fmt(sol.sigmaD, 3)} MPa, limit Y_f = ${fmt(sol.YfExit, 3)} MPa`, out);
}

/** Axial stress, flow stress and die pressure along the cone; a dot follows the tagged cross-section. */
function diePanel(x: number, y: number, w: number, h: number, p: DrawParams, sol: DrawSolution, sc: PassScene, xTag: number): Shape[] {
  const B = p.mu / Math.tan(p.alpha * DEG);
  const slab = (p.model ?? 'slab') === 'slab' && B > 1e-9;
  const Y = (e: number) => p.K * Math.pow(Math.max(0, e), p.n);
  const sig = (e: number) => (e <= 0 ? 0 : slab ? ((p.K * Math.pow(e, p.n)) / (p.n + 1)) * (1 + 1 / B) * (1 - Math.exp(-B * e)) : sol.sigmaD * Math.pow(e / sol.eps, p.n + 1));
  const L = sc.xE - sc.xC;
  const xa = sc.xC - L * 0.12;
  const xb = sc.xE + L * 0.2;
  const gx = x + 14;
  const gw = w - 28 - 66;
  const gy = y + h - 22;
  const top = Math.max(sol.YfExit, sol.sigmaD) * 1.04;
  const gh = h - 46;
  const X = (q: number) => gx + (gw * (q - xa)) / (xb - xa);
  const V = (v: number) => gy - (gh * clamp(v, 0, top)) / top;
  const xs = Array.from({ length: 49 }, (_, i) => lerp(sc.xC, sc.xE, i / 48));
  const e = (q: number) => strainAt(sc, q, sol.eps);
  const end = X(xb);
  const ySig = V(sol.sigmaD);
  const yY = V(sol.YfExit);
  const yP = V(sol.pDieExit);
  // keep the three labels apart
  const order: [number, string, Fill][] = ([[yY, 'Y', 'ink'], [ySig, 'σ_x', 'velocity'], [yP, 'p', 'force']] as [number, string, Fill][]).sort((a, b) => a[0] - b[0]);
  for (let i = 1; i < 3; i++) order[i][0] = Math.max(order[i][0], order[i - 1][0] + 13);
  const over = Math.max(0, order[2][0] - (gy + 2));
  const val: Record<string, number> = { Y: sol.YfExit, 'σ_x': sol.sigmaD, p: sol.pDieExit };
  const out: Shape[] = [
    line([P(X(sc.xE), gy), P(X(sc.xE), gy - gh)], 'muted', 0.8, { dash: '3 3' }),
    line([P(X(sc.xC), gy), P(X(sc.xC), gy - gh)], 'muted', 0.8, { dash: '3 3' }),
    line([P(gx, gy), P(end, gy)], 'ink', 1),
    line([...xs.map((q) => P(X(q), V(Y(e(q))))), P(end, yY)], 'ink', 1.3, { dash: '5 3' }),
    line(xs.map((q) => P(X(q), V(Y(e(q)) - sig(e(q))))), 'force', 1.6),
    line([P(gx, gy), ...xs.map((q) => P(X(q), V(sig(e(q))))), P(end, ySig)], 'velocity', 1.9),
    ...order.map(([yy, t, c], i): Shape => ({ k: 'text', at: P(end + 5, yy + 3.5 - over * (i + 1) / 3), text: `${t} ${fmt(val[t], 3)}`, anchor: 'start', fill: c })),
    txt(X(sc.xC), gy + 13, 'entry', 'middle', 'note'),
    txt(X(sc.xE), gy + 13, 'exit', 'middle', 'note'),
  ];
  const q = clamp(xTag, xa, xb);
  out.push(circ(P(X(q), V(sig(e(q)))), 3.4, 'accent', { stroke: 'bg', w: 1 }));
  return inset(x, y, w, h, 'Stresses along the die, MPa', out);
}

function forcePanel(x: number, y: number, w: number, h: number, sol: DrawSolution, sc: PassScene, progress: number): Shape[] {
  const limit = sol.YfExit * sol.Af;
  const ref = sc.broken ? limit : sol.F;
  const top = Math.max(limit, sol.F) * 1.12;
  const gx = x + 14;
  const gw = w - 28;
  const gy = y + h - 20;
  const gh = h - 46;
  const F = (u: number) => ref * passFrame(sc, u).load;
  const pt = (u: number) => P(gx + gw * u, gy - (gh * F(u)) / top);
  const us = [0, T_LOAD, ...(sc.broken ? Array.from({ length: 12 }, (_, i) => lerp(T_LOAD, T_BREAK, (i + 1) / 12)) : []), ...(sc.broken ? [T_BREAK + 1e-4] : []), 1];
  const done = us.filter((u) => u < progress);
  const yL = gy - (gh * limit) / top;
  return inset(x, y, w, h, 'Pulling force over the stroke', [
    poly([P(gx, gy), ...done.map(pt), pt(progress), P(gx + gw * progress, gy)], 'velocity', { op: 0.16 }),
    line([P(gx, yL), P(gx + gw, yL)], 'force', 1.1, { dash: '5 3' }),
    txt(gx + gw, yL + 12, `limit Y_f·A_f = ${fmtScaled(scaleForce(limit), 3)}`, 'end', 'note'),
    line(us.map(pt), 'velocity', 1.7),
    line([P(gx, gy - gh), P(gx, gy), P(gx + gw, gy)], 'ink', 1),
    circ(pt(progress), 3.6, 'force'),
    txt(x + w - 12, y + 13, `F = ${fmtScaled(scaleForce(F(progress)), 3)}`, 'end'),
    txt(gx + gw, gy + 12, 'stroke', 'end', 'note'),
  ]);
}

// ───────────────────────────── one die ─────────────────────────────

/** Die in section, both halves (profile: see `dieProfile`). */
function dieSection(xC: number, xE: number, xL: number, h0: number, hf: number, alpha: number, yc: number, s: number): DieProfile & { shapes: Shape[] } {
  const d = dieProfile(xC, xE, xL, h0, hf, alpha, s);
  const shapes: Shape[] = [];
  for (const q of [-1, 1]) {
    const half = (pts: readonly Pt[]) => pts.map((v) => P(v.x, yc + q * v.y));
    shapes.push(poly(half(d.casing), q < 0 ? 'die' : 'die2', edge()), poly(half(d.nib), q < 0 ? 'tool2' : 'tool', edge(1.2)));
  }
  return { ...d, shapes };
}

/** Jaws and carriage of the draw bench; the product end sits at x. */
function gripper(x: number, yc: number, hf: number): Shape[] {
  const out: Shape[] = [];
  const b = hf + 24;
  out.push(poly([P(x - 8, yc - b), P(x + 46, yc - b), P(x + 46, yc + b), P(x - 8, yc + b), P(x - 8, yc + hf + 15), P(x + 6, yc + hf + 2), P(x + 6, yc - hf - 2), P(x - 8, yc - hf - 15)], 'frame', edge()));
  for (const q of [-1, 1]) {
    // wedge jaw with serrations: the pull tightens the grip
    out.push(poly([P(x - 24, yc + q * hf), P(x + 2, yc + q * hf), P(x + 2, yc + q * (hf + 6)), P(x - 24, yc + q * (hf + 20))], q < 0 ? 'tool' : 'tool2', edge()));
    out.push(line(Array.from({ length: 9 }, (_, i) => P(x - 24 + i * 3.25, yc + q * (hf + (i % 2 === 0 ? 0 : 1.8)))), 'edge', 0.9));
  }
  return out;
}

const NAMES: Record<DrawProcessType, string> = {
  wire_single: 'Axial section, wire and rod drawing on a draw bench',
  wire_tandem: 'Tandem wire drawing with capstans',
  tube_sinking: 'Axial section, tube sinking',
  tube_fixed_plug: 'Axial section, tube drawing on a fixed plug',
  tube_floating_plug: 'Axial section, tube drawing on a floating plug',
  tube_moving_mandrel: 'Axial section, tube drawing on a moving mandrel',
};

/** Outline of one drawn piece as a closed section (solid) or as its two wall halves (tube). */
const halves = (pts: readonly Pt[], tube: boolean): Pt[][] => {
  const n = pts.length / 2;
  if (tube) return [-1, 1].map((q) => pts.map((v) => P(v.x, CY + q * v.y)));
  const top = pts.slice(0, n);
  return [[...top.map((v) => P(v.x, CY - v.y)), ...top.map((v) => P(v.x, CY + v.y)).reverse()]];
};

function internalTool(sc: PassScene, f: PassFrame): { shapes: Shape[]; label: Shape | null } {
  const { riF, xE, xL } = sc;
  const r = Math.min(riF, sc.ri0);
  if (sc.kind === 'tube_fixed_plug') {
    const x1 = Math.min(sc.xTouch, xE - 4) - 10;
    const rod = Math.max(1.6, r * 0.42);
    const anchored = sc.back0 > 36;
    const x0 = anchored ? 18 : -10;
    return {
      shapes: [
        ...(anchored ? [box(4, CY - 24, 14, 48, 'die', edge())] : []),
        box(x0, CY - rod, x1 - 12 - x0, 2 * rod, 'steel', { cyl: 'x', ...edge(0.9) }),
        poly([P(x1 - 14, CY - rod), P(x1 - 10, CY - r + 2), P(x1, CY - r), P(xL + 3, CY - r), P(xL + 5, CY - r + 2), P(xL + 5, CY + r - 2), P(xL + 3, CY + r), P(x1, CY + r), P(x1 - 10, CY + r - 2), P(x1 - 14, CY + rod)], 'carbide', edge()),
      ],
      label: lead(P(lerp(x1, xL, 0.3), CY + r * 0.5), P(250, CY + 116), 'Fixed plug on a tie rod', 'end'),
    };
  }
  if (sc.kind === 'tube_floating_plug') {
    const cap = sc.tool(-1e4);
    const beta = (sc.tool(xE - 1) - sc.tool(xE)) || 0.05;
    const xq = cap > r + 0.3 ? xE - (cap - r) / beta : xE - 20;
    const b = clamp(cap * 1.3, 16, 44);
    const y = (q: number, v: number) => CY + q * v;
    const pts = (q: number) => [P(xq - b, y(q, cap - 2.5)), P(xq - b + 3, y(q, cap)), P(xq, y(q, cap)), P(xE, y(q, r)), P(xL + 3, y(q, r)), P(xL + 5, y(q, r - 2))];
    const arrows: Shape[] = [];
    if (f.load > 0.2 && r > 7) arrows.push(vec(P(xE - 2, CY - 4), P(xq - 8, CY - 4), 'force', undefined, 1.6), vec(P(xq + 4, CY + 5), P(xL + 2, CY + 5), 'velocity', undefined, 1.6));
    return { shapes: [poly([...pts(-1), ...pts(1).reverse()], 'carbide', edge()), ...arrows], label: lead(P(xq - b * 0.6, CY + cap * 0.5), P(250, CY + 116), 'Floating plug: cone push-back = land friction', 'end') };
  }
  if (sc.kind === 'tube_moving_mandrel') {
    const dx = f.outTravel + f.gap;
    const a = sc.mandrel0 + dx;
    return { shapes: [box(a, CY - r, f.front + 4 - a, 2 * r, 'steel', { cyl: 'x', ...edge() })], label: lead(P(Math.max(a + 8, 30), CY + r * 0.4), P(250, CY + 116), 'Mandrel moves with the drawn tube', 'end') };
  }
  return { shapes: [], label: null };
}

function singleDie(p: DrawParams, sol: DrawSolution, progress: number, o: DrawOpts): Scene & { H: number; scale: string } {
  const sc = passScene(p, sol);
  const f = passFrame(sc, progress);
  const { xC, xE, xL, h0, hf, tube, kind } = sc;
  const tub = kind === 'tube_sinking' ? 'tube' : tube ? 'tube' : p.D0 >= 8 ? 'rod' : 'wire';
  const pieces = productPieces(sc, f, tube ? f.back : -12);
  const strainFill: Fill = { g: 'lin', a: P(xC, 0), b: P(xE, 0), stops: Array.from({ length: 11 }, (_, i): [number, string] => [i / 10, strainColor(strainAt(sc, lerp(xC, xE, i / 10), sol.eps), o.eMax)]) };
  const fill: Fill = o.strain ? strainFill : 'work';

  // tagged cross-section: enters the cone after a third of the stroke
  const T0 = LAYOUT.stroke / sc.R;
  const tag0 = xC - 0.3 * T0;
  const fl = coneFlow(xE, h0, hf, xE - xC);
  const xTagAxis = tube ? sc.map.x(sc.map.q(tag0) + f.inTravel) : fl.at(0, tag0 + f.inTravel).x;

  const g: Shape[] = [];
  // far side of the bore
  if (tube) for (const piece of pieces) {
    const inner = piece.slice(piece.length / 2);
    const bore = [...inner.map((v) => P(v.x, CY - v.y)), ...inner.map((v) => P(v.x, CY + v.y)).reverse()];
    g.push(poly(bore, 'shade', { op: 0.16 }));
  }
  g.push(axis(P(4, CY), P(748, CY)));
  const tool = internalTool(sc, f);
  g.push(...tool.shapes);
  if (sc.kind === 'tube_moving_mandrel' || sc.kind === 'tube_fixed_plug') g.push(axis(P(4, CY), P(748, CY)));

  pieces.forEach((piece, i) => {
    const shift = i === 1 ? f.gap : 0;
    for (const out of halves(piece, tube)) {
      g.push(poly(out, fill));
      const grid: Shape[] = [];
      const pitch = clamp(h0 / 3, 9, 16);
      if (tube) {
        for (const x of markerXs(sc.map, f.inTravel + sc.back0 - Math.floor(sc.back0 / pitch) * pitch, pitch, f.back, f.front - f.gap)) grid.push(line([P(x + shift, CY - h0 - 1), P(x + shift, CY + h0 + 1)], 'shade', 0.9, { op: 0.65 }));
        if (xTagAxis > f.back) grid.push(line([P(xTagAxis + shift, CY - h0 - 1), P(xTagAxis + shift, CY + h0 + 1)], 'accent', 2));
      } else {
        for (let j = -40; j < 60; j++) {
          const l = fl.line(tag0 + j * pitch + f.inTravel, CY).map((v) => P(v.x + shift, v.y));
          if (l[9].x < -20) continue;
          if (Math.min(...l.map((v) => v.x)) > f.front + 4) break;
          grid.push(line(l, j === 0 ? 'accent' : 'shade', j === 0 ? 2 : 0.9, { op: j === 0 ? 1 : 0.65 }));
        }
        for (const q of [-2 / 3, -1 / 3, 1 / 3, 2 / 3]) grid.push(line([P(-12, CY + q * h0), P(xC, CY + q * h0), P(xE, CY + q * hf), P(W, CY + q * hf)], 'shade', 0.7, { op: 0.5 }));
      }
      g.push(clipTo(out, grid), poly(out, 'none', edge()));
    }
    // ductile fracture faces
    if (f.parted && f.neck) {
      const x = i === 0 ? f.neck.x : f.neck.x + f.gap;
      const r = productRadius(sc, f, f.neck.x - 1e-3);
      g.push(...(tube ? [[-r, -sc.riF], [sc.riF, r]] : [[-r, r]]).map(([a, b]) => line([0, 1, 2, 3, 4, 5].map((j) => P(x + (j % 2 === 0 ? 0 : i === 0 ? 2.4 : -2.4), CY + lerp(a, b, j / 5))), 'crack', 1.7)));
    }
  });

  // die, lubricant, bolster
  const d = dieSection(xC, xE, xL, h0, hf, sc.alpha, CY, 1);
  for (const q of [-1, 1]) g.push(poly(d.oil.map((v) => P(v.x, CY + q * v.y)), 'oil', { op: 0.85 }));
  g.push(...d.shapes);
  for (const q of [-1, 1]) g.push(poly([P(d.xBack, CY + q * (hf + 18)), P(d.xBack + 15, CY + q * (hf + 18)), P(d.xBack + 15, CY + q * (d.rOut + 8)), P(d.xBack, CY + q * (d.rOut + 8))], q < 0 ? 'die2' : 'die', edge()));

  // puller
  g.push(...gripper(f.front, CY, hf));
  const xF = f.front + 46;
  const ref = sc.broken ? sol.YfExit * sol.Af : sol.F;
  if (f.load > 0.02 && xF < 740) g.push(vec(P(xF + 2, CY), P(xF + 2 + 12 + 30 * f.load, CY), 'force', undefined, 2.6));

  // labels
  const yTop = CY - d.rOut;
  const yBelow = CY + d.rOut;
  const tight = d.xFace < 108;
  g.push(
    tight ? lead(P(d.xB + 26, CY - (d.rB + 4)), P(d.xB + 40, yTop - 10), 'Carbide nib', 'start') : lead(P(lerp(d.xB, xL, 0.45), CY - (d.rB + 7)), P(d.xFace - 18, yTop + 6), 'Carbide nib', 'end'),
    lead(P(d.xBack - 5, CY - d.rOut + 8), P(d.xBack + 34, yTop + 2), 'Steel casing', 'start'),
    tight ? lead(P((d.xFace + d.xB) / 2 + 3, CY + h0 + 4), P(d.xB + 10, yBelow + 16), 'Lubricant', 'start') : lead(P((d.xFace + d.xB) / 2 + 3, CY + h0 + 4), P(d.xFace - 18, yBelow + 14), 'Lubricant', 'end'),
    lead(P((xE + xL) / 2, CY + hf + 1.5), P(d.xBack + 34, yBelow + 2), `Bearing land, approach angle 2α = ${fmt(2 * p.alpha, 3)}°`, 'start'),
  );
  if (tool.label && tool.label.k === 'leader') g.push({ ...tool.label, at: P(d.xBack + 34, yBelow + 18), anchor: 'start' });
  // diameters and speeds
  const xd = tube ? Math.max(f.back + 18, 60) : 64;
  if (xd < d.xFace - 34) {
    g.push(dim(P(xd, CY - h0), P(xd, CY + h0), 0.1, ''), txt(xd + 2, CY - h0 - 8, tube ? `Ø${fmt(p.D0, 3)} × ${fmt(p.t0 ?? 0, 3)} mm` : `Ø${fmt(p.D0, 3)} mm`));
    if (!f.parted) g.push(vec(P(xd - 14, CY + h0 + 13), P(xd + 10, CY + h0 + 13), 'velocity'), txt(Math.min(xd - 14, d.xFace - 106), CY + h0 + 29, `v₀ = ${fmt(sol.vEntry, 3)} m/s`, 'start'));
  }
  if (!sc.broken) {
    const xo = Math.min(d.xBack + 42, (d.xBack + 15 + f.front - 24) / 2);
    g.push(dim(P(xo, CY - hf), P(xo, CY + hf), 0.1, ''), txt(Math.max(xo, d.xBack + 22 + (tube ? 38 : 24)), CY - hf - 30, tube ? `Ø${fmt(p.Df, 3)} × ${fmt(p.tf ?? 0, 3)} mm` : `Ø${fmt(p.Df, 3)} mm`), line([P(xo, CY - hf - 26), P(xo, CY - hf - 2)], 'ink', 0.6, { note: true }));
    const L = clamp(24 * sc.R, 24, 72);
    const xv = Math.max(f.front - 8, d.xBack + 122); // right of the label of the casing
    if (progress > T_LOAD) g.push(vec(P(xv, CY - hf - 37), P(xv + L, CY - hf - 37), 'velocity'), txt(xv, CY - hf - 46, `v = ${fmt(p.vExit, 3)} m/s`, 'start'));
  } else if (f.neck) {
    const x = f.neck.x;
    g.push(lead(P(x, CY - productRadius(sc, f, x - 0.01) - 1), P(Math.max(x, d.xBack + 60), yTop + 32), f.parted ? 'Ductile fracture at the die exit' : 'Necking: σ reaches Y_f', 'start'));
  }

  const F = fmtScaled(scaleForce(ref * f.load), 3);
  const done = sc.broken ? 0 : clamp((progress - T_LOAD) / (1 - T_LOAD), 0, 1);
  const ratio = (100 * sol.sigmaD) / sol.YfExit;
  return {
    H: 372,
    shapes: [
      ...limitPanel(12, 10, 240, 116, p, sol),
      ...diePanel(260, 10, 240, 116, p, sol, sc, xTagAxis),
      ...forcePanel(508, 10, 240, 116, sol, sc, progress),
      ...g,
      ...scaleBar(746, 362, sc.k, 70),
    ],
    view: NAMES[kind],
    scale: sc.note ? `${sc.note[0].toUpperCase()}${sc.note.slice(1)}` : 'To scale',
    phase: sc.broken ? (f.parted ? 'product broken, drawing stops' : 'overload, necking at the exit') : progress < T_LOAD ? 'load builds up' : 'steady drawing',
    stages: sc.broken
      ? [['Load', T_LOAD], ['Necking', T_BREAK], [`Broken ${tub}: the stock in the die stands still`, 1]]
      : [['Load', T_LOAD], [`Steady drawing, one bench stroke shown in slow motion`, 1]],
    hud: [
      ['Area reduction r', `${fmt(sol.r * 100, 3)} % (ε = ${fmt(sol.eps, 3)})`],
      ['σ_d / Y_f', `${fmt(ratio, 3)} %${sc.broken ? ', not drawable' : ''}`],
      ['Pulling force now', F],
      ['Power P = F·v', sc.broken ? 'no steady drawing' : fmtScaled(scalePower(sol.P * (progress > T_LOAD ? 1 : 0)), 3)],
      ...(kind === 'tube_sinking' ? ([['Bore', 'free surface, wall set by the metal flow']] as [string, string][]) : tube ? ([['Wall', `${fmt(p.t0 ?? 0, 3)} → ${fmt(p.tf ?? 0, 3)} mm between die and ${kind === 'tube_moving_mandrel' ? 'mandrel' : 'plug'}`]] as [string, string][]) : ([['Drawn length', `${fmt(p.vExit * 10 * done, 3)} m after ${fmt(10 * done, 2)} s`]] as [string, string][])),
    ],
  };
}

// ───────────────────────────── tandem ─────────────────────────────

function passBars(x: number, y: number, w: number, h: number, passes: readonly PassResult[]): Shape[] {
  const gx = x + 14;
  const gw = w - 28;
  const gy = y + h - 20;
  const gh = h - 46;
  const top = Math.max(...passes.flatMap((q) => [q.sigmaD, q.YfExit])) * 1.1;
  const step = gw / passes.length;
  const bw = Math.min(34, step * 0.56);
  const out: Shape[] = [line([P(gx, gy), P(gx + gw, gy)], 'ink', 1)];
  passes.forEach((q, i) => {
    const cx = gx + step * (i + 0.5);
    const bad = q.sigmaD >= q.YfExit;
    const hh = (gh * q.sigmaD) / top;
    const yy = gy - (gh * q.YfExit) / top;
    out.push(box(cx - bw / 2, gy - hh, bw, hh, bad ? 'force' : 'velocity', { stroke: 'edge', w: 0.8, op: 0.85 }), line([P(cx - bw / 2 - 4, yy), P(cx + bw / 2 + 4, yy)], 'ink', 2));
    if (passes.length <= 10 || i === 0 || i === passes.length - 1) out.push(txt(cx, gy + 12, passes.length <= 6 ? `die ${q.index}` : `${q.index}`, 'middle', 'note'));
    if (passes.length <= 6) out.push(txt(cx + bw / 2 + 4, gy - 5, `${fmt((100 * q.sigmaD) / q.YfExit, 3)} %`, 'start', 'note'));
  });
  return inset(x, y, w, h, 'Drawing stress σ_d (bar) against Y_f (line) at each die', out);
}

/** Flow curve with the strain interval of every die; the area under an interval is the ideal work of that pass. */
function flowCurvePanel(x: number, y: number, w: number, h: number, p: DrawParams, passes: readonly PassResult[], eNow: number): Shape[] {
  const gx = x + 14;
  const gw = w - 28 - 54;
  const gy = y + h - 20;
  const gh = h - 44;
  const eEnd = p.anneal ? passes[0].eps : passes[passes.length - 1].epsPre + passes[passes.length - 1].eps;
  const eM = eEnd * 1.04;
  const Y = (e: number) => p.K * Math.pow(Math.max(0, e), p.n);
  const top = Y(eM) * 1.06;
  const q = (e: number) => P(gx + (gw * e) / eM, gy - (gh * Y(e)) / top);
  const curve = (a: number, b: number) => Array.from({ length: 25 }, (_, i) => q(lerp(a, b, (i / 24) ** (a === 0 ? 2 : 1))));
  const out: Shape[] = [];
  if (p.anneal) out.push(poly([P(gx, gy), ...curve(0, eEnd), P(q(eEnd).x, gy)], 'velocity', { op: 0.16 }));
  else
    passes.forEach((s, i) => {
      const a = s.epsPre;
      const b = s.epsPre + s.eps;
      out.push(poly([P(q(a).x, gy), ...curve(a, b), P(q(b).x, gy)], 'velocity', { op: i % 2 === 0 ? 0.14 : 0.28 }), line([P(q(b).x, gy), q(b)], 'muted', 0.8));
      if (passes.length <= 6) out.push(txt((q(a).x + q(b).x) / 2, gy - 5, `die ${s.index}`, 'middle', 'note'));
    });
  const e = clamp(eNow, 0, eM);
  out.push(line(curve(0, eM), 'velocity', 1.8), line([P(gx, gy - gh), P(gx, gy), P(gx + gw, gy)], 'ink', 1), circ(q(e), 3.6, 'accent', { stroke: 'bg', w: 1 }));
  out.push(txt(gx + gw + 6, gy + 3, `ε = ${fmt(e, 2)}`, 'start'), txt(gx + gw + 6, gy - gh + 12, fmt(Y(eEnd), 3), 'start'), txt(gx + gw + 6, gy - gh + 24, 'MPa', 'start', 'note'));
  return inset(x, y, w, h, p.anneal ? 'Flow curve Y = Kεⁿ, annealed: each die starts at ε = 0' : 'Flow curve Y = Kεⁿ: cold work adds up from die to die', out);
}

function tandem(p: DrawParams, sol: DrawSolution, passes: readonly PassResult[], Ptotal: number, progress: number, o: DrawOpts): Scene & { H: number; scale: string } {
  const sc = tandemScene(p, passes);
  const f = tandemFrame(sc, progress);
  const { y0, stations, map } = sc;
  const N = passes.length;
  const last = stations[stations.length - 1];
  const fail = sc.fail >= 0 ? (stations.find((s) => s.pass.index === sc.fail + 1) as Station) : null;
  const g: Shape[] = [axis(P(4, y0), P(last.c.x + 12, y0))];

  // capstans with the wire wound on them (no slip: surface speed = wire speed)
  const eOut = (s: Station) => (p.anneal ? s.pass.eps : s.pass.epsPre + s.pass.eps);
  stations.forEach((s, j) => {
    const ring: Fill = o.strain ? eCol(o, eOut(s)) : 'work';
    g.push(circ(s.c, s.r + 2 * s.hout, ring, edge(1)));
    if (s.hout > 2.4) g.push(circ(s.c, s.r + s.hout, undefined, { stroke: 'shade', w: 0.6, op: 0.6 }));
    g.push(...roll(s.c, s.r, f.spin[j].deg, { fill: s.last ? 'frame' : 'steel', marks: 3 }), ...rotArrow(s.c, s.r * 0.68, -2.1, -1.0));
  });

  // wire: pieces between the gaps in the drawing and the fracture
  const cuts: [number, number][] = [];
  for (const s of stations) if (s.gap) cuts.push(s.gap);
  if (f.parted && fail) cuts.push([sc.xFailTail, f.tail]);
  cuts.sort((a, b) => a[0] - b[0]);
  const ends = [-12, ...cuts.flat(), last.c.x];
  const tagQ = map.q(stations[0].x0 - 50);
  const xTag = map.x(tagQ + f.down);
  for (let i = 0; i + 1 < ends.length; i += 2) {
    const [a, b] = [ends[i], ends[i + 1]];
    if (b - a < 0.5) continue;
    const xs = new Set([a, b]);
    for (const s of stations) for (const x of [s.x0 - 0.01, s.x0, s.x1, s.x1 + 0.01]) if (x > a && x < b) xs.add(x);
    const l = [...xs].sort((u, v) => u - v);
    const end1 = f.parted && fail && b === sc.xFailTail;
    const end0 = f.parted && fail && a === f.tail;
    const hh = (x: number) => sc.half(x === b ? x - 0.01 : x + 0.001) * ((end1 && x === b) || (end0 && x === a) ? 0.45 : 1);
    if (end1) { l.splice(l.length - 1, 0, b - 9); }
    if (end0) { l.splice(1, 0, a + 9); }
    l.sort((u, v) => u - v);
    const top = l.map((x) => P(x, y0 - hh(x)));
    const out = [...top, ...top.map((v) => P(v.x, 2 * y0 - v.y)).reverse()];
    const fill: Fill = o.strain ? { g: 'lin', a: P(a, 0), b: P(b, 0), stops: Array.from({ length: 33 }, (_, j): [number, string] => [j / 32, strainColor(sc.eps(lerp(a, b, j / 32)), o.eMax)]) } : 'work';
    // the wire lies down on the bull block at its last tangent point: no end face there
    g.push(poly(out, fill), line(top, 'edge', 1), line(top.map((v) => P(v.x, 2 * y0 - v.y)), 'edge', 1));
    const travel = fail && a < sc.xFailTail && a < fail.x1 ? f.up : f.down;
    const marks: Shape[] = markerXs(map, travel + (tagQ % 22), 22, a, b).map((x) => line([P(x, y0 - 40), P(x, y0 + 40)], 'shade', 0.9, { op: 0.65 }));
    if (xTag > a && xTag < b && progress < 0.999) marks.push(line([P(xTag, y0 - 40), P(xTag, y0 + 40)], 'accent', 2.4));
    g.push(clipTo(out, marks));
    // the drawing is broken here
    if (i + 2 < ends.length && !end1) g.push(...[0, 4].map((dx) => line([P(b + dx - 2, y0 + 12), P(b + dx + 2, y0 - 12)], 'ink', 1)));
    if (i > 0 && !end0) g.push(...[-4, 0].map((dx) => line([P(a + dx - 2, y0 + 12), P(a + dx + 2, y0 - 12)], 'ink', 1)));
    if (end1 || end0) g.push(line([P(end1 ? b : a, y0 - hh(end1 ? b : a)), P(end1 ? b : a, y0 + hh(end1 ? b : a))], 'crack', 2));
  }

  // dies
  stations.forEach((s) => {
    const d = dieSection(s.x0, s.x1, s.x1 + 7, s.hin, s.hout, Math.atan2(s.hin - s.hout, s.x1 - s.x0), y0, 0.62);
    g.push(...d.shapes);
    const cx = (d.xFace + d.xBack) / 2;
    const yT = y0 - Math.max(d.rOut, 40) - 8;
    g.push(txt(cx, yT - 14, `Die ${s.pass.index}`, 'middle', 'title'), txt(cx, yT, `Ø${fmt(s.pass.Din, 3)} → Ø${fmt(s.pass.Dout, 3)} mm`));
    const yL = s.c.y + s.r + 2 * s.hout + 16;
    g.push(txt(s.c.x, yL, s.last ? 'Bull block' : `Capstan ${s.pass.index}`, 'middle'), txt(s.c.x, yL + 14, `v = ${fmt(s.pass.vOut, 3)} m/s`, 'middle', 'note'));
    if (s.gap) g.push(txt((s.gap[0] + s.gap[1]) / 2, y0 - 32, `${s.skipped} ${s.skipped > 1 ? 'dies' : 'die'}`, 'middle', 'note'), txt((s.gap[0] + s.gap[1]) / 2, y0 - 20, 'not shown', 'middle', 'note'));
    if (s.last && !fail) g.push(vec(P(d.xBack + 6, y0 - s.hout - 11), P(d.xBack + 40, y0 - s.hout - 11), 'force', undefined, 2));
  });
  const yv = stations.length > 2 ? 56 : 28;
  g.push(vec(P(8, y0 + yv), P(32, y0 + yv), 'velocity'), txt(8, y0 + yv + 16, `v₀ = ${fmt(passes[0].vEntry, 3)} m/s`, 'start'));
  if (fail && f.parted) g.push(lead(P(sc.xFailTail + 2, y0 - 3), P(Math.min(sc.xFailTail + 40, 600), y0 - 34), `Wire breaks behind die ${fail.pass.index}`, 'start'));

  const worst = passes.reduce((a, b) => (b.sigmaD / b.YfExit > a.sigmaD / a.YfExit ? b : a));
  const lp = passes[N - 1];
  const coneNote = sc.coneShort ? ', long cones shortened' : '';
  return {
    H: 388,
    shapes: [
      ...passBars(12, 10, 364, 118, passes),
      ...flowCurvePanel(384, 10, 364, 118, p, passes, clamp(sc.eps(Math.min(xTag, last.c.x)), 0, 99)),
      ...g,
      ...scaleBar(746, 152, sc.k, 60),
    ],
    view: NAMES.wire_tandem,
    scale: `${sc.schematic ? 'Thin wire enlarged' : 'Wire diameters to scale'}, capstans smaller${coneNote}`,
    phase: fail ? (f.parted ? 'wire broken, machine stops' : 'overload at a die') : 'steady drawing',
    stages: fail ? [['Running', T_BREAK], ['Capstans coast to rest', T_BREAK + 0.35], ['Machine stopped', 1]] : [[`Steady drawing through ${N} ${N > 1 ? 'dies' : 'die'}`, 1]],
    hud: [
      ['Strain per die', `ε = ${fmt(sol.eps / N, 3)} (total ${fmt(sol.eps, 3)})`],
      ['Speed ratio v_N / v₀', `${fmt(sol.A0 / sol.Af, 3)} = A₀/A_f`],
      ['Pulling force, last die', fmtScaled(scaleForce(lp.F), 3)],
      ['Total power', fail ? 'no steady drawing' : fmtScaled(scalePower(Ptotal), 3)],
      ['Highest σ_d / Y_f', `${fmt((100 * worst.sigmaD) / worst.YfExit, 3)} % at die ${worst.index}`],
    ],
  };
}

// ───────────────────────────── all variants ─────────────────────────────

export function drawingDrawing(p: DrawParams, sol: DrawSolution, tan: { passes: PassResult[]; Ptotal: number } | null, progress: number, o: DrawOpts): Scene & { H: number; scale: string } {
  return tan ? tandem(p, sol, tan.passes, tan.Ptotal, progress, o) : singleDie(p, sol, progress, o);
}
