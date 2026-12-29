/**
 * Technical drawing of the machining operations. Motion comes from the tested frames in scene.ts; speeds, forces,
 * chip geometry and costs come from the solved cut. Plan views of the lathe are seen from above with the operator at the
 * bottom (the work turns so that its top surface runs down onto the rake face of the tool); end views look from the
 * tailstock towards the chuck (the work turns counter-clockwise).
 */
import { arcPts, type Pt } from '../../core/geometry2d';
import { fmt, fmtScaled, scaleForce, scalePower } from '../../core/format';
import { clamp, lerp } from '../../core/numeric';
import { rect, type Fill, type Scene, type Shape } from '../../core/shapes';
import { DEG, P, TAU, axis, box, chuck, circ, clipTo, dim, inset, labelWidth, lead, line, mod, place, poly, rotArrow, scaleBar, tailstock, txt, vec } from '../../core/tech';
import { bladeTool, commaChips, helicalChip, latheTool, merchantPanel, millingCutter, twistDrill } from '../../core/cutting';
import { passForce, usesDavg, type MachParams, type MachSolution, type PassPlan } from './model';
import {
  LATHE,
  boreFrame,
  broachFrame,
  broachTeethInCut,
  drillEntry,
  drillFrame,
  endMillFrame,
  faceFrame,
  faceMillFrame,
  grooveFrame,
  millFrame,
  passFrame,
  passTime,
  revolutions,
  rotatingStripes,
  taperFrame,
  threadFrame,
  toothLoad,
  turnFrame,
} from './scene';

export const W = 760;
const { cy } = LATHE;
/** Bottom row of panels. */
const PY = 240;
const PH = 148;
const H = PY + PH + 8;
const PA = [8, PY, 268, PH] as const;
const PB = [284, PY, 230, PH] as const;
const PC = [522, PY, 230, PH] as const;

export interface EconInputs {
  tl: number;
  tc: number;
  Co: number;
  Ct: number;
  rNose: number;
}

export interface MachDrawing extends Scene {
  H: number;
  scale: string;
}

const F = (N: number) => fmtScaled(scaleForce(N), 3);
const Pw = (W_: number) => fmtScaled(scalePower(W_), 3);
const mm = (v: number, s = 3) => `${fmt(v, s)} mm`;
const turnLike = (p: MachParams) => ['turning', 'boring', 'facing', 'grooving', 'taper'].includes(p.mode);

// ───────────────────────────── panels ─────────────────────────────

function merchant(p: MachParams, sol: MachSolution, [x, y, w, h]: readonly number[], t: number): Shape[] {
  return merchantPanel(x, y, w, h, { rake: p.rake, phi: sol.phiDeg, beta: sol.betaDeg, Fc: F(sol.Fc), Ft: turnLike(p) ? F(sol.Ft) : undefined, t });
}

interface Series {
  f: (u: number) => number;
  stroke?: Fill;
  w?: number;
  dash?: string;
  area?: boolean;
}

/** Small x–y plot over u = 0..1 with a marker that follows the animation. */
function plotPanel(
  [x, y, w, h]: readonly number[],
  title: string,
  o: { series: Series[]; yMax: number; u: number; now?: number; xl: string; xr: string; yLabel: string; rows?: string[]; band?: [number, number]; marks?: [number, string][] },
): Shape[] {
  const rows = o.rows ?? [];
  const gx = x + 14;
  const gw = w - 28;
  const gy = y + 26;
  const gh = h - 50 - 13 * rows.length;
  const X = (u: number) => gx + gw * u;
  const Y = (v: number) => gy + gh - (gh * clamp(v, 0, o.yMax * 1.05)) / (o.yMax || 1);
  const us = Array.from({ length: 81 }, (_, i) => i / 80);
  const out: Shape[] = [];
  if (o.band) out.push(box(X(o.band[0]), gy, X(o.band[1]) - X(o.band[0]), gh, 'velocity', { op: 0.1 }));
  for (const s of o.series) {
    const pts = us.map((u) => P(X(u), Y(s.f(u))));
    if (s.area) out.push(poly([P(X(0), Y(0)), ...pts.filter((_, i) => us[i] <= o.u), P(X(o.u), Y(s.f(o.u))), P(X(o.u), Y(0))], s.stroke ?? 'velocity', { op: 0.14 }));
    out.push(line(pts, s.stroke ?? 'velocity', s.w ?? 1.6, { dash: s.dash }));
  }
  for (const [u, lab] of o.marks ?? []) out.push(line([P(X(u), gy + 4), P(X(u), gy + gh)], 'muted', 0.8, { dash: '3 2' }), txt(X(u), gy, lab, 'middle', 'note'));
  const yNow = Y(o.now ?? o.series[0].f(o.u));
  out.push(
    line([P(gx, gy - 4), P(gx, gy + gh), P(gx + gw, gy + gh)], 'ink', 1),
    line([P(X(o.u), gy + gh), P(X(o.u), yNow)], 'force', 0.8, { dash: '2 2' }),
    circ(P(X(o.u), yNow), 3.4, 'force', { stroke: 'bg', w: 1 }),
    txt(gx, gy + gh + 11, o.xl, 'start', 'note'),
    txt(gx + gw, gy + gh + 11, o.xr, 'end', 'note'),
    txt(gx + 4, gy - 1, o.yLabel, 'start', 'note'),
  );
  rows.forEach((r, i) => out.push(txt(x + 10, y + h - 10 - 13 * (rows.length - 1 - i), r, 'start')));
  return inset(x, y, w, h, title, out);
}

type ChipKind = 'turning' | 'boring' | 'facing';

/**
 * Uncut layer of one revolution, magnified: feed f along the feed direction, depth d across it, at κ_r = 90°
 * (the orthogonal model of the solver: t₀ = f, w = d).
 */
function chipPanel([x, y, w, h]: readonly number[], kind: ChipKind, f: number, d: number, rows: string[], dl = 'd'): Shape[] {
  const dMax = kind === 'facing' ? 70 : 48;
  const k = Math.min(dMax / Math.max(d, 1e-6), (kind === 'facing' ? 26 : 60) / Math.max(f, 1e-6));
  const fp = Math.max(3, k * f);
  const dp = Math.max(3, k * d);
  const O = kind === 'facing' ? P(x + 70, y + 66) : kind === 'boring' ? P(x + 120, y + 100) : P(x + 120, y + 38);
  // canonical frame: a along the feed (negative = ahead of the tool), b across the depth towards the uncut surface
  const map = (a: number, b: number): Pt => (kind === 'facing' ? P(O.x + b, O.y + a) : kind === 'boring' ? P(O.x + a, O.y - b) : P(O.x + a, O.y + b));
  const Q = (pts: [number, number][]) => pts.map(([a, b]) => map(a, b));
  const big = 300;
  const art: Shape[] = [
    poly(Q([[-big, -big], [-big, dp], [-fp, dp], [-fp, 0], [big, 0], [big, -big]]), 'work', { stroke: 'edge', w: 1 }),
    poly(Q([[-fp, 0], [-fp, dp], [0, dp], [0, 0]]), 'chip', { stroke: 'force', w: 1.2 }),
    poly(Q([[0, 0], [0, Math.max(dp + 8, 28)], [26, Math.max(dp + 12, 32)], [28, 3]]), 'brass', { stroke: 'edge', w: 1 }),
    line(Q([[0, 0], [0, Math.max(dp + 8, 28)]]), 'force', 1.4),
    line(Q([[-fp * 2, 0], [-fp * 2, dp]]), 'muted', 0.8, { dash: '2 2' }),
  ];
  const out: Shape[] = [clipTo(rect(x + 1, y + 18, w - 2, h - 54), art)];
  const at = (a: number, b: number) => map(a, b);
  if (kind === 'facing') {
    out.push({ k: 'dim', a: at(-fp, dp), b: at(0, dp), off: -10, text: '' }, txt(at(0, dp).x + 16, at(-fp / 2, dp).y + 4, 'f', 'start'));
    out.push({ k: 'dim', a: at(-fp - 8, 0), b: at(-fp - 8, dp), off: -0.01, text: '' }, txt(at(0, dp / 2).x, at(-fp - 13, 0).y, dl, 'middle'));
    out.push(vec(at(30, dp + 40), at(6, dp + 40), 'velocity', 'feed', 1.3));
  } else {
    const s = kind === 'boring' ? -1 : 1;
    out.push({ k: 'dim', a: at(-fp, dp), b: at(0, dp), off: -0.01, text: '' }, txt(at(-fp / 2, dp).x, at(0, dp).y + s * 18, 'f', 'middle'));
    out.push({ k: 'dim', a: P(x + 24, at(0, 0).y), b: P(x + 24, at(0, dp).y), off: 0.01, text: '' }, txt(x + 14, (at(0, 0).y + at(0, dp).y) / 2 + 4, dl, 'middle'));
    out.push(vec(at(68, 14), at(40, 14), 'velocity', 'feed', 1.3));
  }
  rows.slice(0, 2).forEach((r, i) => out.push(txt(x + 10, y + h - 23 + 14 * i, r, 'start')));
  out.push(txt(x + w - 8, y + 13, fp > k * f + 0.01 || dp > k * d + 0.01 ? 'not to scale' : 'true ratio', 'end', 'note'));
  return inset(x, y, w, h, kind === 'facing' ? 'Uncut layer per turn' : 'Uncut layer, κ_r = 90°', out);
}

/** Taylor line V·Tⁿ = C in log–log axes with the operating point and the edge life used so far. */
function taylorPanel(box_: readonly number[], p: MachParams, sol: MachSolution, used: number): Shape[] {
  const [x, y, w, h] = box_;
  const gx = x + 30;
  const gw = w - 44;
  const gy = y + 24;
  const gh = h - 74;
  const V = sol.V_tool;
  const lv0 = Math.log10(V / 4);
  const lv1 = Math.log10(V * 4);
  const T = (v: number) => Math.pow(p.C_taylor / v, 1 / p.n_taylor);
  const lt0 = Math.log10(Math.max(1e-3, T(V * 4)));
  const lt1 = Math.log10(Math.max(T(V / 4), T(V * 4) * 10));
  const X = (v: number) => gx + (gw * (Math.log10(v) - lv0)) / (lv1 - lv0);
  const Y = (t: number) => gy + gh - (gh * (Math.log10(Math.max(1e-9, t)) - lt0)) / (lt1 - lt0);
  const out: Shape[] = [
    line([P(gx, gy - 4), P(gx, gy + gh), P(gx + gw, gy + gh)], 'ink', 1),
    line([P(X(V / 4), Y(T(V / 4))), P(X(V * 4), Y(T(V * 4)))], 'velocity', 1.7),
    line([P(X(V), gy + gh), P(X(V), Y(T(V))), P(gx, Y(T(V)))], 'force', 0.8, { dash: '2 2' }),
    circ(P(X(V), Y(T(V))), 3.4, 'force', { stroke: 'bg', w: 1 }),
    txt(gx + gw, gy + gh + 11, 'V, log', 'end', 'note'),
    txt(gx - 4, gy + 2, 'T', 'end', 'note'),
    txt(X(V) + 6, Y(T(V)) - 6, `T = ${fmt(T(V), 3)} min`, 'start'),
    txt(gx, gy + gh + 11, `V = ${fmt(V, 3)} m/min`, 'start', 'note'),
  ];
  const bx = x + 10;
  const by = y + h - 18;
  const bw = w - 20;
  const u = clamp(used, 0, 1);
  out.push(box(bx, by, bw, 8, 'bg', { stroke: 'edge', w: 0.7 }), box(bx, by, bw * u, 8, u > 0.8 ? 'force' : 'heat', { op: 0.85 }), txt(bx, by - 4, `Edge life used: ${fmt(used * 100, 3)} %`, 'start', 'note'));
  return inset(x, y, w, h, `Tool life, V·Tⁿ = C (n = ${fmt(p.n_taylor, 3)})`, out);
}

// ───────────────────────────── lathe pieces ─────────────────────────────

/** Tool tip of the end view (from the tailstock): insert on the operator side, rake face up, with F_c and V. */
function endTool(tip: Pt, rake: number, Fc: string, turns: number, chip = true): Shape[] {
  const a = clamp(rake, -30, 40) * DEG;
  const s = 30;
  const ins = [tip, P(tip.x - s, tip.y + s * Math.tan(a)), P(tip.x - s, tip.y + 20), P(tip.x - 20 * Math.tan(7 * DEG), tip.y + 20)];
  return [
    box(tip.x - 64, tip.y + 6, 40, 22, 'steel', { stroke: 'edge' }),
    poly(ins, 'brass', { stroke: 'edge', w: 1.1 }),
    ...(chip ? helicalChip(P(tip.x - 2, tip.y - 2), -Math.PI / 2 - 0.35 - a * 0.4, turns, { len: 30, r: 4.5, w: 1.8 }) : []),
    ...(chip ? [vec(P(tip.x - 22, tip.y - 34), P(tip.x - 22, tip.y + 22 * Math.tan(a) - 1.5), 'force', Fc ? 'F_c' : undefined, 1.8)] : []),
  ];
}

interface EndOpts {
  /** Radius of the largest diameter behind the end face, when it is larger than R0. */
  outer?: number;
  R0: number;
  /** Radius of the free end face, ring R_in..R0 is freshly cut. */
  Rin: number;
  rTip: number;
  turns: number;
  title: string;
  Fc: string;
  rake: number;
  N: number;
  bore?: number;
  chip?: boolean;
  extra?: Shape[];
}

/** Label right of the rotation arrow; long numbers on large bars are pushed back into the picture, above the arrow. */
const speedLabel = (x: number, y: number, text: string): Shape[] => [x + text.length * 6 > W - 4 ? txt(W - 6, y - 8, text, 'end', 'note') : txt(x, y, text, 'start', 'note')];

function endView(c: Pt, o: EndOpts): Shape[] {
  const ang = -o.turns * TAU; // counter-clockwise seen from the tailstock
  const Ro = o.outer ?? o.R0;
  const out: Shape[] = [circ(c, o.R0, 'fresh', { stroke: 'edge', w: 1.1 }), circ(c, o.Rin, 'work', { stroke: 'edge', w: 1 })];
  if (o.bore) out.push(circ(c, o.bore, 'bg', { stroke: 'edge', w: 1 }));
  out.push(...(o.extra ?? []));
  const r0 = o.bore ? o.bore + 3 : o.Rin * 0.15;
  const r1 = o.Rin - 3;
  if (r1 > r0 + 3) out.push(line([P(c.x + r0 * Math.cos(ang), c.y + r0 * Math.sin(ang)), P(c.x + r1 * Math.cos(ang), c.y + r1 * Math.sin(ang))], 'accent', 2, { cap: 'round' }));
  out.push(
    axis(P(c.x - o.R0 - 10, c.y), P(c.x + o.R0 + 10, c.y)),
    axis(P(c.x, c.y - o.R0 - 10), P(c.x, c.y + o.R0 + 10)),
    ...rotArrow(c, Ro + 9, -0.35, -1.35),
    ...speedLabel(c.x + (Ro + 14) * Math.cos(-0.9) + 2, c.y + (Ro + 14) * Math.sin(-0.9) - 2, `N = ${fmt(o.N, 4)} rpm`),
    ...endTool(P(c.x - o.rTip, c.y), o.rake, o.Fc, o.turns, o.chip),
    txt(c.x, c.y + Ro + 28, o.title, 'middle', 'note'),
  );
  return out;
}

/** Chalk lines along a turning bar: they run towards the operator (+y) on the visible half. */
const chalk = (x0: number, x1: number, r: number, turns: number, flip = false): Shape[] =>
  x1 - x0 > 2 ? rotatingStripes(turns).map((c) => line([P(x0, cy + (flip ? -c : c) * r * 0.93), P(x1, cy + (flip ? -c : c) * r * 0.93)], 'shade', 1.1, { op: 0.55 })) : [];

/** Facing tool, plan view: main edge across the face (along +x), shank towards the operator. */
function facingTool(tip: Pt): Shape[] {
  const q = (a: number, b: number) => P(tip.x + a, tip.y + b);
  return [
    poly([q(12, 6), q(14, 29), q(30, 32), q(30, 78), q(-2, 78), q(-2, 26), q(3, 21)], 'steel', { stroke: 'edge', w: 1.1 }),
    poly([q(0, 0), q(21, 0), q(24, 21.5), q(3, 21.5)], 'brass', { stroke: 'edge', w: 1.1 }),
    circ(q(12, 11.5), 4.2, 'steel', { stroke: 'edge', w: 0.9 }),
    line([q(0, 0), q(21, 0)], 'force', 1.6),
  ];
}

/** Feed arrow ahead of the tool (towards −x) with its label underneath, or behind the arrow where the label would reach `xLeft`. */
function feedArrow(xTool: number, y: number, label: string, slope = 0, dir: 1 | -1 = 1, xLeft = -Infinity): Shape[] {
  const a = P(xTool - 8 - (dir < 0 ? 30 : 0), y);
  const b = P(a.x - 30 * dir, y + 30 * slope * dir);
  const tight = xTool - 10 - labelWidth(label) < xLeft;
  return [vec(a, b, 'velocity', undefined, 1.6), tight ? txt(Math.max(a.x, b.x) + 8, y + 4, label, 'start') : txt(clamp(xTool - 10, 116, 512), y + 15, label, 'end')];
}

function hud(p: MachParams, sol: MachSolution): [string, string][] {
  const revs = revolutions(p, sol);
  return [
    ['Cutting speed V', usesDavg(p.mode) ? `${fmt(sol.V_tool, 4)} m/min, max ${fmt(sol.V_mmin, 4)}` : `${fmt(sol.V_mmin, 4)} m/min${['grooving', 'threading'].includes(p.mode) ? `, mean ${fmt(sol.Vavg_ms * 60, 4)}` : ''}`],
    ['MRR', `${fmt(sol.MRR_mm3min / 1000, 4)} cm³/min`],
    ['Power, torque', `${Pw(sol.Pc)}, ${fmt(sol.Torque_Nm, 3)} N·m`],
    ['Revolutions', `${fmt(revs.real, 4)} per pass, ${fmt(revs.vis, 3)} drawn`],
  ];
}

const scaleNote = (parts: [boolean, string][]) => {
  const off = parts.filter(([ok]) => !ok).map(([, s]) => s);
  return off.length ? `To scale except ${off.join(', ')}` : 'To scale';
};

// ───────────────────────────── lathe operations ─────────────────────────────

function turning(p: MachParams, sol: MachSolution, progress: number): MachDrawing {
  const f = turnFrame(p, progress);
  const turns = revolutions(p, sol).vis * progress;
  const { R0, Rf, xTool } = f;
  const g: Shape[] = [
    axis(P(24, cy), P(530, cy)),
    ...chuck(f.xFace, cy, R0 + 22, R0, turns * 360),
    box(f.xFace, cy - R0, xTool - f.xFace, 2 * R0, 'work', { cyl: 'x', stroke: 'edge' }),
    box(xTool, cy - Rf, f.xStart - xTool, 2 * Rf, 'fresh', { cyl: 'x', stroke: 'edge' }),
    ...chalk(f.xFace + 20, xTool, R0, turns),
    ...chalk(xTool, f.xStart - 2, Rf, turns),
    ...tailstock(f.xStart, cy, 14),
    ...latheTool(P(xTool, cy + Rf), { square: true }),
    ...(progress > 0.005 && progress < 0.999 ? helicalChip(P(xTool + 3, cy + Rf + 3), 0.42, turns, { len: 54, r: 6, w: clamp(1.4 + p.f * 3, 1.4, 4.5) }) : []),
    ...feedArrow(xTool, cy + R0 + 30, `f = ${fmt(p.f, 3)} mm/rev`),
    dim(P(f.xEnd, cy - R0), P(f.xStart, cy - R0), 14, `l = ${mm(p.Lcut)}`),
    lead(P(f.xFace + 30, cy - R0 + 1), P(f.xFace + 30, 14), `Ø${fmt(p.D, 3)} work`, 'middle'),
    lead(P(f.xStart - 18, cy - Rf + 1), P(f.xStart - 4, 14), `Ø${fmt(p.D - 2 * p.d, 3)} machined`, 'middle'),
    ...endView(P(650, cy), { R0, Rin: Rf, rTip: Rf, turns, title: 'End view from the tailstock', Fc: F(sol.Fc), rake: p.rake, N: p.N }),
    ...scaleBar(744, 226, f.k, 70),
  ];
  return {
    H,
    shapes: [clipTo(rect(0, 0, W, PY - 4), g), ...merchant(p, sol, PA, progress * 14), ...chipPanel(PB, 'turning', p.f, p.d, [`A = f·d = ${fmt(p.f * p.d, 3)} mm², w = d`, `t₀ = f, t_c = t₀/r_c = ${mm(sol.tc)}`]), ...taylorPanel(PC, p, sol, (progress * sol.tm_s) / 60 / sol.T_life_min)],
    view: 'Plan view of straight turning, end view from the tailstock',
    scale: scaleNote([[f.lengthToScale, 'length shortened'], [f.depthToScale, 'depth of cut enlarged']]),
    phase: progress < 1 ? 'turning' : 'pass complete',
    hud: hud(p, sol),
  };
}

/** Roughing and finishing passes: the same cut as `turning`, pass after pass, with the pass plan and the MRR over time. */
function passTurning(p: MachParams, sol: MachSolution, progress: number): MachDrawing {
  const plan = p.plan as PassPlan;
  const f = passFrame(p, progress);
  const { R, rAhead, rNow, rTool, xTool, pass } = f;
  const turns = revolutions(p, sol).vis * progress;
  const n = plan.passes.length;
  const last = plan.passes[n - 1];
  const rEnd = (f.k * last.D1) / 2;
  const split = f.cutting ? Math.min(xTool, f.xStart) : f.xEnd;
  const Fc = passForce(p, pass);
  const kind = pass.kind === 'rough' ? 'roughing' : 'finishing';
  const c = P(650, cy);
  const g: Shape[] = [
    axis(P(24, cy), P(530, cy)),
    ...chuck(f.xFace, cy, R + 22, R, turns * 360),
    box(f.xFace, cy - R, f.xEnd - f.xFace, 2 * R, 'work', { cyl: 'x', stroke: 'edge' }),
    ...(split - f.xEnd > 0.01 ? [box(f.xEnd, cy - rAhead, split - f.xEnd, 2 * rAhead, f.index === f.shown[0] ? 'work' : 'fresh', { cyl: 'x', stroke: 'edge' })] : []),
    ...(f.xStart - split > 0.01 ? [box(split, cy - rNow, f.xStart - split, 2 * rNow, 'fresh', { cyl: 'x', stroke: 'edge' })] : []),
    ...chalk(f.xFace + 20, f.xEnd, R, turns),
    ...chalk(f.xEnd, split, rAhead, turns),
    ...chalk(split, f.xStart - 2, rNow, turns),
    ...(rNow > rEnd + 0.5 ? [-1, 1].map((q) => line([P(f.xEnd, cy + q * rEnd), P(f.xStart, cy + q * rEnd)], 'accent', 1, { dash: '4 3' })) : []),
    ...tailstock(f.xStart, cy, Math.min(14, rEnd)),
    ...latheTool(P(xTool, cy + rTool), { square: true }),
    ...(f.cutting && f.u > 0.01 && f.u < 0.99 ? helicalChip(P(xTool + 3, cy + rNow + 3), 0.42, turns, { len: 54, r: 6, w: clamp(1.4 + pass.f * 3, 1.4, 4.5) }) : []),
    ...feedArrow(xTool, cy + R + 30, f.cutting ? `f = ${fmt(pass.f, 3)} mm/rev` : 'return', 0, f.cutting ? 1 : -1),
    dim(P(f.xEnd, cy - R), P(f.xStart, cy - R), 14, `l = ${mm(p.Lcut)}`),
    lead(P(f.xFace + 20, cy - R + 1), P(f.xFace + 14, 14), `Ø${fmt(p.D, 4)} stock`, 'middle'),
    lead(P(f.xStart - 18, cy - rNow + 1), P(f.xStart + 2, 14), `Ø${fmt(pass.D1, 4)} now`, 'middle'),
    circ(c, R, 'work', { stroke: 'edge', w: 1 }),
    ...endView(c, { outer: R, R0: rAhead, Rin: rNow, rTip: rTool, turns, title: 'End view from the tailstock', Fc: F(Fc), rake: p.rake, N: pass.N, chip: f.cutting }),
    ...scaleBar(744, 226, f.k, 70),
  ];
  // diameters of the plan: every pass takes its column down to the next diameter
  const [x, y, w, h] = PA;
  const gx = x + 44;
  const gw = w - 58;
  const gy = y + 28;
  const gh = h - 76;
  const step = gw / n;
  const Y = (D: number) => gy + (gh * (p.D - D)) / (p.D - last.D1);
  const gap = step > 6 ? step * 0.12 : 0;
  const schedule = inset(x, y, w, h, `Pass plan: ${plan.groups.map((q) => `${q.n} ${q.kind === 'rough' ? 'roughing' : 'finishing'}`).join(' + ')}`, [
    ...plan.passes.map((q, i) =>
      box(gx + i * step + gap / 2, Y(q.D0), step - gap, Math.max(0.8, Y(q.D1) - Y(q.D0)), i === f.index ? 'force' : q.kind === 'rough' ? 'velocity' : 'heat', { op: i <= f.index ? 0.85 : 0.3 }),
    ),
    line([P(gx - 4, gy - 4), P(gx - 4, gy + gh), P(gx + gw, gy + gh)], 'ink', 1),
    txt(gx - 8, gy + 4, `Ø${fmt(p.D, 4)}`, 'end', 'note'),
    txt(gx - 8, gy + gh + 3, `Ø${fmt(last.D1, 4)}`, 'end', 'note'),
    txt(gx, gy + gh + 12, 'pass 1', 'start', 'note'),
    txt(gx + gw, gy + gh + 12, `${n}`, 'end', 'note'),
    txt(x + 10, y + h - 22, `Pass ${f.index + 1} of ${n}, ${kind}`, 'start'),
    txt(x + 10, y + h - 9, `Ø${fmt(pass.D0, 4)} → Ø${fmt(pass.D1, 4)} mm, d = ${mm(pass.d)}`, 'start'),
  ]);
  // removal rate over the cutting time: the area of a block is the volume of its pass
  const [bx, by, bw, bh] = PC;
  const mx = bx + 14;
  const mw = bw - 28;
  const my = by + 28;
  const mh = bh - 76;
  const top = Math.max(...plan.passes.map((q) => q.MRR));
  const now = passTime(plan, f);
  const T = (t: number) => mx + (mw * t) / plan.t;
  let t0 = 0;
  const blocks = plan.passes.map((q, i): Shape => {
    const b = box(T(t0), my + mh * (1 - q.MRR / top), T(t0 + q.t) - T(t0), (mh * q.MRR) / top, i === f.index ? 'force' : q.kind === 'rough' ? 'velocity' : 'heat', { op: i <= f.index ? 0.7 : 0.25, stroke: n <= 40 ? 'edge' : undefined, w: 0.5 });
    t0 += q.t;
    return b;
  });
  const removal = inset(bx, by, bw, bh, 'Removal rate over the cutting time', [
    ...blocks,
    line([P(mx, my - 6), P(mx, my + mh), P(mx + mw, my + mh)], 'ink', 1),
    line([P(T(now), my - 4), P(T(now), my + mh)], 'force', 1.2, { dash: '3 2' }),
    txt(mx + 4, my - 2, 'MRR', 'start', 'note'),
    txt(mx, my + mh + 12, '0', 'start', 'note'),
    txt(mx + mw, my + mh + 12, `${fmt(plan.t, 4)} min`, 'end', 'note'),
    txt(bx + 10, by + bh - 22, `MRR now ${fmt(pass.MRR / 1000, 4)} cm³/min`, 'start'),
    txt(bx + 10, by + bh - 9, `t = ${fmt(now, 3)} of ${fmt(plan.t, 4)} min`, 'start'),
  ]);
  const hidden = f.shown.length < n ? `, ${f.shown.length} of ${n} passes drawn` : '';
  return {
    H,
    shapes: [clipTo(rect(0, 0, W, PY - 4), g), ...schedule, ...chipPanel(PB, 'turning', pass.f, pass.d, [`A = f·d = ${fmt(pass.f * pass.d, 3)} mm², ${kind}`, `V = πD_avg·N = ${fmt((Math.PI * ((pass.D0 + pass.D1) / 2) * pass.N) / 1000, 4)} m/min`]), ...removal],
    view: 'Plan view of roughing and finishing passes, end view from the tailstock',
    scale: scaleNote([[f.lengthToScale, 'length shortened']]) + hidden,
    phase: f.cutting ? `${kind} pass ${f.index + 1}` : 'return',
    hud: [
      ['Pass', `${f.index + 1} of ${n}, ${kind}${f.cutting ? '' : ', tool returns'}`],
      ['Diameter', `Ø${fmt(pass.D0, 4)} → Ø${fmt(pass.D1, 4)} mm`],
      ['Spindle and feed speed', `${fmt(pass.N, 4)} rpm, ${fmt(pass.f * pass.N, 4)} mm/min`],
      ['Cutting time', `${fmt(now, 3)} of ${fmt(plan.t, 4)} min`],
    ],
    stages: f.stages,
  };
}

function taper(p: MachParams, sol: MachSolution, progress: number): MachDrawing {
  const f = taperFrame(p, progress);
  const turns = revolutions(p, sol).vis * progress;
  const xs = Array.from({ length: 25 }, (_, i) => lerp(f.xTool, f.xStart, i / 24));
  const cone = [...xs.map((x) => P(x, cy - f.rAt(x))), ...xs.map((x) => P(x, cy + f.rAt(x))).reverse()];
  const half = (f.halfR0 - f.halfR1) / f.len;
  const g: Shape[] = [
    axis(P(24, cy), P(540, cy)),
    ...chuck(LATHE.xFace, cy, f.halfR0 + 22, f.halfR0, turns * 360),
    box(LATHE.xFace, cy - f.halfR0, f.xTool - LATHE.xFace, 2 * f.halfR0, 'work', { cyl: 'x', stroke: 'edge' }),
    poly(cone, 'fresh', { cyl: 'x', stroke: 'edge' }),
    ...chalk(LATHE.xFace + 20, f.xTool, f.halfR0, turns),
    line([P(f.xTool, cy + f.rTool), P(f.xEnd, cy + f.halfR0)], 'accent', 1, { dash: '4 3' }),
    line([P(f.xTool, cy - f.rTool), P(f.xEnd, cy - f.halfR0)], 'accent', 1, { dash: '4 3' }),
    ...tailstock(f.xStart, cy, 12),
    ...latheTool(P(f.xTool, cy + f.rTool), { square: true }),
    ...(progress > 0.005 && progress < 0.999 ? helicalChip(P(f.xTool + 3, cy + f.rTool + 3), 0.42, turns, { len: 50, r: 6, w: clamp(1.4 + p.f * 3, 1.4, 4.5) }) : []),
    ...feedArrow(f.xTool, cy + f.halfR0 + 30, 'feed along the taper', half),
    dim(P(f.xEnd, cy - f.halfR0), P(f.xStart, cy - f.halfR0), 14, `l = ${mm(p.Lcut)}`),
    lead(P(f.xEnd - 14, cy - f.halfR0 + 1), P(f.xEnd - 14, 14), `D₀ = Ø${fmt(p.D, 3)}`, 'middle'),
    lead(P(f.xStart - 6, cy - f.halfR1 + 1), P(f.xStart + 10, 14), `D₁ = Ø${fmt(p.Dsmall, 3)}, θ = ${fmt(sol.taperDeg, 3)}°`, 'middle'),
    line(arcPts(f.xStart, cy - f.halfR1, 40, Math.PI, Math.PI + Math.atan(half), 8), 'ink', 0.8),
    line([P(f.xStart, cy - f.halfR1), P(f.xStart - 44, cy - f.halfR1)], 'ink', 0.6),
    ...endView(P(650, cy), { R0: f.halfR0, Rin: f.halfR1, rTip: f.rTool, turns, title: 'End view from the tailstock', Fc: F(sol.Fc), rake: p.rake, N: p.N }),
    ...scaleBar(744, 226, f.k, 70),
  ];
  const dNow = (f.halfR0 - f.rTool) / f.k;
  const R0mm = p.D / 2;
  const P0 = (u: number) => {
    const r = lerp(p.Dsmall / 2, R0mm, u);
    return (sol.utUsed * p.f * p.N * Math.PI * (R0mm * R0mm - r * r)) / 60;
  };
  return {
    H,
    shapes: [
      clipTo(rect(0, 0, W, PY - 4), g),
      ...merchant(p, sol, PA, progress * 14),
      ...chipPanel(PB, 'turning', p.f, Math.max(dNow, 1e-3), [`d now ${mm(dNow)}, A = f·d = ${fmt(p.f * dNow, 3)} mm²`, `t₀ = f = ${mm(p.f)}`]),
      ...plotPanel(PC, 'Cutting power along the taper', { series: [{ f: P0, stroke: 'force', area: true }], yMax: P0(0) * 1.15, u: progress, xl: 'small end', xr: 'large end', yLabel: 'P', rows: [`P now ${Pw(P0(progress))}, mean ${Pw(sol.Pc)}`] }),
    ],
    view: 'Plan view of taper turning, end view from the tailstock',
    scale: scaleNote([[f.lengthToScale, 'length shortened']]),
    phase: 'taper turning',
    hud: hud(p, sol),
  };
}

function facing(p: MachParams, sol: MachSolution, progress: number): MachDrawing {
  const f = faceFrame(p, progress);
  const turns = revolutions(p, sol).vis * progress;
  const { R0, r, xCut, dPx } = f;
  const c = P(560, cy);
  // spiral feed marks on the faced ring: material cut at turn τ has turned on by (turns − τ) since
  const spiral: Pt[] = [];
  const n = Math.max(2, Math.ceil(turns * 48));
  for (let i = 0; i <= n; i++) {
    const tau = (turns * i) / n;
    const rr = R0 * (1 - tau / Math.max(turns, 1e-9) * progress);
    const a = Math.PI - TAU * (turns - tau);
    spiral.push(P(c.x + rr * Math.cos(a), c.y + rr * Math.sin(a)));
  }
  const g: Shape[] = [
    axis(P(24, cy), P(400, cy)),
    ...chuck(f.xFace, cy, R0 + 22, R0, turns * 360),
    box(f.xFace, cy - R0, xCut - f.xFace, 2 * R0, 'work', { cyl: 'x', stroke: 'edge' }),
    ...(r > 0.4 ? [box(xCut, cy - r, dPx, 2 * r, 'work', { cyl: 'x', stroke: 'edge' })] : []),
    line([P(xCut, cy - R0), P(xCut, cy - r)], 'fresh', 2.2),
    line([P(xCut, cy + r), P(xCut, cy + R0)], 'fresh', 2.2),
    ...chalk(f.xFace + 20, xCut, R0, turns),
    ...facingTool(P(xCut, cy + r)),
    ...(progress > 0.005 && progress < 0.999 ? helicalChip(P(xCut + 4, cy + r + 2), 1.1, turns, { len: 46, r: 5.5, w: clamp(1.4 + p.f * 3, 1.4, 4.5) }) : []),
    vec(P(xCut + 48, cy + r + 46), P(xCut + 48, cy + r + 20), 'velocity', undefined, 1.6),
    txt(xCut + 56, cy + r + 38, `f = ${fmt(p.f, 3)} mm/rev`, 'start'),
    dim(P(xCut, cy - R0), P(xCut + dPx, cy - R0), 14, `d = ${mm(p.d)}`),
    lead(P(f.xFace + 40, cy - R0 + 1), P(f.xFace + 40, 14), `Ø${fmt(p.D, 3)} bar`, 'middle'),
    ...endView(c, {
      R0,
      Rin: Math.max(r, 0.01),
      rTip: r,
      turns,
      title: 'End view from the tailstock: spiral lay',
      Fc: F(sol.Fc),
      rake: p.rake,
      N: p.N,
      extra: [clipTo(arcPts(c.x, c.y, R0, 0, TAU, 48), [line(spiral, 'shade', 0.8, { op: 0.7 })])],
    }),
    ...scaleBar(744, 226, f.k, 70),
  ];
  const Vr = (u: number) => sol.V_mmin * (1 - u);
  return {
    H,
    shapes: [
      clipTo(rect(0, 0, W, PY - 4), g),
      ...merchant(p, sol, PA, progress * 14),
      ...chipPanel(PB, 'facing', p.f, p.d, [`A = f·d = ${fmt(p.f * p.d, 3)} mm²`, `t₀ = f, t_c = t₀/r_c = ${mm(sol.tc)}`]),
      ...plotPanel(PC, 'Speed and power fall to the axis', {
        series: [{ f: Vr, stroke: 'velocity', area: true }],
        yMax: sol.V_mmin,
        u: progress,
        xl: 'outer Ø',
        xr: 'axis',
        yLabel: 'V = πDN',
        rows: [`V ${fmt(Vr(progress), 3)} m/min, P ${Pw(sol.Fc * (Vr(progress) / 60))}`, `mean V ${fmt(sol.Vavg_ms * 60, 3)} m/min (D/2)`],
      }),
    ],
    view: 'Plan view of facing, end view from the tailstock',
    scale: scaleNote([[f.depthToScale, 'depth of cut enlarged']]),
    phase: progress < 1 ? 'radial feed to the axis' : 'face complete',
    hud: hud(p, sol),
  };
}

function grooving(p: MachParams, sol: MachSolution, progress: number): MachDrawing {
  const f = grooveFrame(p, progress);
  const turns = revolutions(p, sol).vis * progress;
  const R0 = f.halfR0;
  const rIn = R0 - f.depthPx;
  const xG = f.xG;
  const xR = xG + f.wPx;
  const drop = f.separated ? 10 : 0;
  const c = P(600, cy);
  const g: Shape[] = [
    axis(P(24, cy), P(450, cy)),
    ...chuck(LATHE.xFace, cy, R0 + 22, R0, turns * 360),
    poly([P(LATHE.xFace, cy - R0), P(xG, cy - R0), P(xG, cy - rIn), P(xR, cy - rIn), P(xR, cy - R0), ...(f.separated ? [P(xR, cy + R0)] : [P(f.xBarR, cy - R0), P(f.xBarR, cy + R0)]), P(xR, cy + R0), P(xR, cy + rIn), P(xG, cy + rIn), P(xG, cy + R0), P(LATHE.xFace, cy + R0)].filter((q, i, a) => i === 0 || q.x !== a[i - 1].x || q.y !== a[i - 1].y), 'work', { cyl: 'x', stroke: 'edge' }),
    ...(f.separated ? [place([box(xR, cy - R0, f.xBarR - xR, 2 * R0, 'work', { cyl: 'x', stroke: 'edge' })], drop * 0.3, drop)] : []),
    ...(rIn > 0.5 ? [line([P(xG + 0.6, cy - rIn), P(xR - 0.6, cy - rIn)], 'fresh', 2), line([P(xG + 0.6, cy + rIn), P(xR - 0.6, cy + rIn)], 'fresh', 2)] : []),
    ...chalk(LATHE.xFace + 20, xG, R0, turns),
    ...(f.separated ? [] : chalk(xR, f.xBarR, R0, turns)),
    ...bladeTool(P(xG + f.wPx / 2, cy + rIn), f.wPx, { len: 110 }),
    ...(progress > 0.005 && progress < 0.999 ? helicalChip(P(xG + f.wPx / 2, cy + rIn + 4), Math.PI / 2 - 0.5, turns, { len: 36, r: Math.min(7, f.wPx * 0.4 + 2), w: clamp(1.4 + p.f * 3, 1.4, 4.5) }) : []),
    vec(P(xR + 40, cy + R0 + 50), P(xR + 40, cy + R0 + 24), 'velocity', undefined, 1.6),
    txt(xR + 48, cy + R0 + 42, `f = ${fmt(p.f, 3)} mm/rev`, 'start'),
    dim(P(xG, cy - R0), P(xR, cy - R0), 14, `w = ${mm(p.wMill)}`),
    lead(P(LATHE.xFace + 40, cy - R0 + 1), P(LATHE.xFace + 40, 14), `Ø${fmt(p.D, 3)} bar`, 'middle'),
    ...endView(c, {
      R0,
      Rin: Math.max(rIn, 0.01),
      rTip: Math.max(rIn, 0),
      turns,
      title: f.cutOff ? 'Section through the parting groove' : 'Section through the groove',
      Fc: F(sol.Fc),
      rake: p.rake,
      N: p.N,
      extra: [circ(c, R0, undefined, { stroke: 'edge', w: 0.8, dash: '5 3' })],
    }),
  ];
  if (f.cutOff && progress > 0.6) g.push(txt(xR + 30, cy - R0 - 8, f.separated ? 'Part cut off' : 'Cut-off: plunge to the axis', 'start', 'title'));
  const Vr = (u: number) => (Math.PI * (p.D - 2 * p.d * u) * p.N) / 1000;
  const T = (u: number) => (sol.Fc * (p.D / 2 - p.d * u)) / 1000;
  return {
    H,
    shapes: [
      clipTo(rect(0, 0, W, PY - 4), g),
      ...merchant(p, sol, PA, progress * 14),
      ...chipPanel(PB, 'facing', p.f, p.wMill, [`A = f·w = ${fmt(p.f * p.wMill, 3)} mm²`, `t₀ = f, w = tool width`], 'w'),
      ...plotPanel(PC, 'Speed and torque over the plunge', {
        series: [{ f: Vr, stroke: 'velocity', area: true }],
        yMax: Vr(0),
        u: progress,
        xl: `Ø${fmt(p.D, 3)}`,
        xr: `Ø${fmt(p.D - 2 * p.d, 3)}`,
        yLabel: 'V',
        rows: [`V ${fmt(Vr(progress), 3)} m/min, T = F_c·r = ${fmt(T(progress), 3)} N·m`],
      }),
    ],
    view: f.cutOff ? 'Plan view of cutting off, section through the groove' : 'Plan view of grooving, section through the groove',
    scale: scaleNote([[f.widthToScale, 'tool width']]),
    phase: f.separated ? 'part cut off' : 'radial plunge',
    hud: hud(p, sol),
    stages: f.cutOff ? [['Plunge to the axis', 0.995], ['Off', 1]] : undefined,
  };
}

function threading(p: MachParams, sol: MachSolution, progress: number): MachDrawing {
  const f = threadFrame(p, progress);
  const { R, pitchPx: pp, hPx } = f;
  const relief = [f.xEnd - 0.8 * pp, f.xEnd + 0.12 * pp];
  // groove depth on a silhouette whose roots sit at `phase` + k·p
  const depth = (x: number, phase: number) => {
    if (x >= relief[0] && x <= relief[1]) return hPx + 2;
    if (x < f.xEnd || x > f.xStart) return 0;
    const hReg = f.cutting ? (x >= f.xTool ? f.hNow : f.hAhead) : f.hNow;
    const dx = Math.abs(mod(x - phase + pp / 2, pp) - pp / 2);
    return Math.max(0, hReg - dx * Math.sqrt(3));
  };
  const silhouette = (phase: number, s: 1 | -1) => {
    const pts: Pt[] = [];
    for (let x = LATHE.xFace; x <= f.xStart + 1e-6; x += 0.5) pts.push(P(x, cy + s * (R - depth(x, phase))));
    pts.push(P(f.xStart, cy + s * (R - depth(f.xStart, phase))));
    return pts;
  };
  const bot = silhouette(f.rootPhase, 1);
  const top = silhouette(f.rootPhase + pp / 2, -1);
  const helix: Shape[] = [];
  for (let xb = f.rootPhase + Math.ceil((f.xEnd - f.rootPhase) / pp) * pp; xb <= f.xStart + pp / 2; xb += pp) {
    const pts: Pt[] = [];
    for (let i = 0; i <= 16; i++) {
      const psi = (i / 16) * Math.PI;
      const x = xb - (pp * psi) / TAU;
      const h = depth(x, f.rootPhase + (pp * psi) / TAU);
      if (x < f.xEnd || x > f.xStart || h <= 0.3) continue;
      pts.push(P(x, cy + (R - h) * Math.cos(psi)));
    }
    if (pts.length > 1) helix.push(line(pts, 'shade', 1.1, { op: 0.75 }));
  }
  const c = P(632, cy);
  const g: Shape[] = [
    axis(P(24, cy), P(520, cy)),
    ...chuck(LATHE.xFace, cy, R + 22, R, f.turns * 360),
    poly([...top, ...bot.reverse()], 'fresh', { cyl: 'x', stroke: 'edge' }),
    box(LATHE.xFace, cy - R, relief[0] - LATHE.xFace, 2 * R, 'work', { cyl: 'x', stroke: 'edge' }),
    ...chalk(LATHE.xFace + 20, relief[0], R, f.turns),
    clipTo(rect(f.xEnd, 0, f.xStart - f.xEnd, 240), helix),
    ...tailstock(f.xStart, cy, 12),
    ...bladeTool(P(f.xTool, cy + f.rTool), 2 * 14 * Math.tan(30 * DEG), { v: 14, len: 100 }),
    ...(f.cutting && progress > 0.003 ? helicalChip(P(f.xTool + 2, cy + f.rTool + 4), 0.55, f.turns, { len: 30, r: 4, w: 1.3 }) : []),
    ...feedArrow(f.xTool - 12, cy + R + 34, f.cutting ? `p = ${fmt(p.threadPitch, 3)} mm/rev` : 'rapid return', 0, f.cutting ? 1 : -1),
    dim(P(f.xEnd, cy - R), P(f.xStart, cy - R), 14, `l = ${mm(p.Lcut)}`),
    lead(P(relief[0] + 2, cy - R + hPx * 0.6), P(LATHE.xFace + 36, 14), 'Thread run-out groove', 'middle'),
    ...endView(c, {
      R0: R,
      Rin: R,
      rTip: f.rTool,
      turns: f.turns,
      title: 'End view: major Ø and ¾ root circle',
      Fc: F(sol.Fc),
      rake: 0,
      N: p.N,
      chip: f.cutting,
      extra: [line(arcPts(c.x, c.y, R - hPx, -0.2, 1.5 * Math.PI - 0.2, 40), 'ink', 0.8)],
    }),
  ];
  // magnified profile with the infeed of every pass (constant chip area)
  const [x, y, w, h] = PB;
  const kp = Math.min(96 / p.threadPitch, 56 / (0.6134 * p.threadPitch));
  const pP = p.threadPitch * kp;
  const hP = 0.6134 * p.threadPitch * kp;
  const yS = y + 44;
  const r1 = x + 68;
  const t30 = Math.tan(30 * DEG);
  const prof: Shape[] = [box(x - 2, yS, w + 4, h, 'work', { stroke: 'edge', w: 0.8 })];
  const passes = Math.min(p.passes, 12);
  for (let j = passes; j >= 1; j--) {
    const pn = Math.round((j * p.passes) / passes);
    const hj = hP * Math.sqrt(pn / p.passes);
    const cur = pn === f.pass;
    for (const xc of [r1, r1 + pP]) prof.push(poly([P(xc - hj * t30, yS), P(xc, yS + hj), P(xc + hj * t30, yS)], cur ? 'chip' : pn < f.pass ? 'bg' : 'none', { stroke: cur ? 'force' : 'edge', w: cur ? 1.2 : 0.6, op: pn > f.pass ? 0.55 : 1, dash: pn > f.pass ? '3 2' : undefined }));
  }
  const profile = inset(x, y, w, h, 'Thread profile, infeed per pass', [
    clipTo(rect(x + 1, y + 18, w - 2, h - 54), prof),
    { k: 'dim', a: P(r1, yS), b: P(r1 + pP, yS), off: 12, text: `p = ${mm(p.threadPitch)}` },
    { k: 'dim', a: P(r1 - pP / 2, yS), b: P(r1 - pP / 2, yS + hP), off: -0.01, text: '' },
    txt(r1 - pP / 2 - 6, yS + hP / 2 + 4, 'h', 'end'),
    txt(x + 10, y + h - 23, `h = 0.6134p = ${mm(sol.threadDepth)}, 60° form`, 'start'),
    txt(x + 10, y + h - 9, 'infeed h·√(i/n): equal chip area per pass', 'start', 'note'),
  ]);
  const bars: Shape[] = [];
  const [bx, by, bw, bh] = PC;
  const n = p.passes;
  const gw = bw - 40;
  const gh = bh - 76;
  const step = gw / n;
  for (let i = 1; i <= n; i++) {
    const hi = sol.threadDepth * Math.sqrt(i / n);
    const hy = (gh * hi) / sol.threadDepth;
    bars.push(box(bx + 26 + (i - 1) * step + step * 0.15, by + 26 + gh - hy, step * 0.7, hy, i === f.pass ? 'force' : i < f.pass ? 'velocity' : 'muted', { op: i <= f.pass ? 0.85 : 0.3 }));
  }
  const infeed = inset(bx, by, bw, bh, 'Infeed per pass', [
    ...bars,
    line([P(bx + 24, by + 22), P(bx + 24, by + 26 + gh), P(bx + bw - 12, by + 26 + gh)], 'ink', 1),
    txt(bx + 28, by + 26 + gh + 11, 'pass 1', 'start', 'note'),
    txt(bx + bw - 12, by + 26 + gh + 11, `${n}`, 'end', 'note'),
    txt(bx + 10, by + bh - 23, `Pass ${f.pass} of ${n}: depth ${mm(sol.threadDepth * Math.sqrt(f.pass / n))}`, 'start'),
    txt(bx + 10, by + bh - 9, `t = n_p·l/(pN) = ${fmt(sol.tm_s, 3)} s`, 'start'),
  ]);
  return {
    H,
    shapes: [clipTo(rect(0, 0, W, PY - 4), g), ...merchant(p, sol, PA, progress * 30), ...profile, ...infeed],
    view: 'Plan view of single-point threading (right-hand), end view',
    scale: `Pitch and thread depth enlarged ${fmt(f.enlarged, 2)}×${p.passes > f.passesDrawn.length ? `, passes ${f.passesDrawn.join(', ')} of ${p.passes} drawn` : ''}`,
    phase: f.cutting ? `pass ${f.pass}` : 'retract and return',
    hud: [...hud(p, sol).slice(0, 3), ['Revolutions', `${fmt(p.Lcut / p.threadPitch, 4)} per pass × ${p.passes} passes`]],
    stages: f.stages,
  };
}

function boring(p: MachParams, sol: MachSolution, progress: number): MachDrawing {
  const f = boreFrame(p, progress);
  const turns = revolutions(p, sol).vis * progress;
  const { r0, r1, Rout, xTool } = f;
  const xF = LATHE.xFace;
  const wall = (s: 1 | -1): Pt[] => [P(xF, cy + s * Rout), P(f.xStart, cy + s * Rout), P(f.xStart, cy + s * r1), P(xTool, cy + s * r1), P(xTool, cy + s * r0), P(xF, cy + s * r0)];
  const g: Shape[] = [
    // far half of the bore, seen through the section
    box(xF, cy - r0, xTool - xF, 2 * r0, 'work', { cyl: 'x', op: 0.75 }),
    box(xTool, cy - r1, f.xStart - xTool, 2 * r1, 'fresh', { cyl: 'x', op: 0.8 }),
    ...chalk(xF + 22, xTool, r0, turns, true),
    ...chalk(xTool, f.xStart - 2, r1, turns, true),
    ...chuck(xF, cy, Rout + 16, Rout, turns * 360),
    poly(wall(-1), 'work', { stroke: 'edge', w: 1.1 }),
    poly(wall(1), 'work', { stroke: 'edge', w: 1.1 }),
    axis(P(24, cy), P(W - 6, cy)),
    // boring bar (not sectioned) with the insert on the operator side
    box(xTool + 5, cy - f.barR, 760, 2 * f.barR, 'steel', { cyl: 'x', stroke: 'edge' }),
    poly([P(xTool, cy + r1), P(xTool + 18, cy + r1 - 5), P(xTool + 20, cy + f.barR * 0.2), P(xTool, cy + f.barR * 0.2)], 'brass', { stroke: 'edge', w: 1.1 }),
    line([P(xTool, cy + r1), P(xTool, cy + r0)], 'force', 1.6),
    box(xTool + 20 + f.len + 60, cy - f.barR - 12, 56, 2 * f.barR + 24, 'frame', { stroke: 'edge' }),
    ...(progress > 0.005 && progress < 0.999 ? helicalChip(P(xTool + 4, cy + r1 - 3), -0.75, turns, { len: 30, r: 4, w: clamp(1.4 + p.f * 3, 1.4, 4) }) : []),
    ...feedArrow(xTool, cy + Rout + 27, `f = ${fmt(p.f, 3)} mm/rev`, 0, 1, xF - 50),
    dim(P(f.xEnd, cy - Rout), P(f.xStart, cy - Rout), 12, `l = ${mm(p.Lcut)}`),
    lead(P(xF + 22, cy - r0 - 1), P(xF + 36, cy - Rout - 26 < 8 ? 10 : cy - Rout - 26), `Bore Ø${fmt(p.D, 3)}`, 'start'),
    lead(P(f.xStart - 10, cy + r1 + 1), P(f.xStart + 36, cy + Rout + 16), `Ø${fmt(p.D + 2 * p.d, 3)} after the pass`, 'start'),
    lead(P(640, cy - f.barR + 2), P(660, Math.max(14, cy - Rout - 8)), 'Boring bar', 'start'),
    ...scaleBar(W - 12, 226, f.k, 70),
  ];
  const [x, y, w, h] = PC;
  const c = P(x + 150, y + 66);
  const ks = 40 / Rout;
  const end = inset(x, y, w, h, 'Section at the tool', [
    circ(c, Rout * ks, 'work', { stroke: 'edge' }),
    circ(c, r1 * ks, 'fresh', { stroke: 'edge' }),
    circ(c, r0 * ks, 'bg', { stroke: 'edge' }),
    circ(c, f.barR * ks, 'steel', { stroke: 'edge', ball: true }),
    line([P(c.x - r0 * ks, c.y + 2), P(c.x - 2, c.y + 2)], 'edge', 1),
    ...rotArrow(c, Rout * ks + 8, -0.35, -1.35),
    line([P(c.x + (r1 * ks + 3) * Math.cos(-turns * TAU), c.y + (r1 * ks + 3) * Math.sin(-turns * TAU)), P(c.x + (Rout * ks - 3) * Math.cos(-turns * TAU), c.y + (Rout * ks - 3) * Math.sin(-turns * TAU))], 'accent', 2, { cap: 'round' }),
    vec(P(c.x - r1 * ks - 12, c.y - 30), P(c.x - r1 * ks - 12, c.y - 3), 'force', 'F_c', 1.6),
    poly([P(c.x - r1 * ks, c.y), P(c.x - r1 * ks + 14, c.y - 3), P(c.x - r1 * ks + 14, c.y + 8), P(c.x - r1 * ks + 2, c.y + 8)], 'brass', { stroke: 'edge' }),
    txt(x + 10, y + h - 23, `T = F_c·D_avg/2 = ${fmt(sol.Torque_Nm, 3)} N·m`, 'start'),
    txt(x + 10, y + h - 9, `D_avg = D + d = ${mm(sol.Davg)}`, 'start', 'note'),
  ]);
  return {
    H,
    shapes: [clipTo(rect(0, 0, W, PY - 4), g), ...merchant(p, sol, PA, progress * 14), ...chipPanel(PB, 'boring', p.f, p.d, [`A = f·d = ${fmt(p.f * p.d, 3)} mm², w = d`, `t₀ = f, t_c = t₀/r_c = ${mm(sol.tc)}`]), ...end],
    view: 'Boring, horizontal section through the axis',
    scale: scaleNote([[f.lengthToScale, 'length shortened'], [f.depthToScale, 'depth of cut enlarged']]) + ', outer Ø assumed',
    phase: 'boring',
    hud: hud(p, sol),
  };
}

// ───────────────────────────── drilling ─────────────────────────────

function drilling(p: MachParams, sol: MachSolution, progress: number): MachDrawing {
  const f = drillFrame(p, progress);
  const turns = revolutions(p, sol).vis * progress;
  const { cx, yTop, halfW: hw, coneH } = f;
  const tipY = yTop + f.shift;
  const ts = Math.tan((clamp(p.point, 60, 180) / 2) * DEG);
  const outline = (depth: number) => {
    const rho = Math.min(hw, depth * ts);
    return depth < coneH ? [P(cx - rho, yTop), P(cx, yTop + depth), P(cx + rho, yTop)] : [P(cx - hw, yTop), P(cx - hw, yTop + depth - coneH), P(cx, yTop + depth), P(cx + hw, yTop + depth - coneH), P(cx + hw, yTop)];
  };
  const hole = outline(f.shift);
  const counted = p.drillPath !== 'clearance';
  const yBot = yTop + f.travel + 34;
  const xl = cx - 112;
  const xr = cx + 112;
  const fin = yTop + f.travel;
  const yF = Math.min(tipY - coneH, yTop + 70); // the feed label follows the drill but stays above the work
  const g: Shape[] = [
    box(xl - 20, yBot, xr - xl + 40, 16, 'frame', { stroke: 'edge' }),
    box(xl - 16, yBot - 46, 16, 46, 'die', { stroke: 'edge' }),
    box(xr, yBot - 46, 16, 46, 'die2', { stroke: 'edge' }),
    poly([P(xl, yTop), ...(f.shift > 0.01 ? hole : []), P(xr, yTop), P(xr, yBot), P(xl, yBot)], 'work', { stroke: 'edge', w: 1.1 }),
    line(outline(f.travel), 'edge', 0.8, { dash: '5 3', op: 0.7 }),
    ...twistDrill(cx, tipY, hw, f.travel + 30, coneH, turns, 50),
    box(cx - hw - 12, tipY - coneH - f.travel - 30 - 50 - 34, 2 * hw + 24, 34, 'steel', { cyl: 'y', stroke: 'edge' }),
    box(cx - hw * 0.8 - 4, tipY - coneH - f.travel - 30 - 50 - 34 - 400, 2 * hw * 0.8 + 8, 400, 'frame', { cyl: 'y', stroke: 'edge' }),
    axis(P(cx, 4), P(cx, yBot + 10)),
    ...(f.shift > 3 && progress < 0.999 ? [...helicalChip(P(cx - hw + 2, yTop - 2), -Math.PI / 2 - 0.9, turns, { len: 40, r: 5, w: clamp(1.4 + p.f * 3, 1.4, 4) }), ...helicalChip(P(cx + hw - 2, yTop - 2), -Math.PI / 2 + 0.9, turns + 0.5, { len: 40, r: 5, w: clamp(1.4 + p.f * 3, 1.4, 4) })] : []),
    vec(P(cx + hw + 30, yF - 120), P(cx + hw + 30, yF - 90), 'velocity', undefined, 1.6),
    txt(cx + hw + 38, yF - 101, `f = ${fmt(p.f, 3)}`, 'start'),
    txt(cx + hw + 38, yF - 87, 'mm/rev', 'start', 'note'),
    dim(P(cx + hw, yTop), P(cx + hw, yTop + f.len), 24, `l = ${mm(p.Lcut)}`),
    ...(counted ? [dim(P(cx, fin - coneH), P(cx, fin), hw + 24, ''), txt(cx + hw + 30, fin + 12, `A = ${mm(sol.pointA)}`, 'start')] : []),
    ...(f.gap > 0 ? [line([P(cx - hw - 24, yTop - f.gap), P(cx, yTop - f.gap)], 'muted', 0.8, { dash: '4 3' }), dim(P(cx - hw - 20, yTop), P(cx - hw - 20, yTop - f.gap), 0.01, ''), txt(cx - hw - 27, yTop - f.gap / 2 + 4, `h = ${mm(sol.clear)}`, 'end')] : []),
    lead(P(xl + 20, yBot - 8), P(xl + 10, yBot + 30), 'Vice jaws', 'start'),
    ...scaleBar(xr + 4, yBot + 34, (2 * hw) / p.D, 60),
  ];
  const A = sol.pointA;
  const path = p.Lcut + sol.approach;
  // depth of the drill point below the surface, negative on the way down to it
  const depth = (u: number) => u * path - sol.clear;
  const s = depth(progress);
  const load = (u: number) => (depth(u) < 0 ? 0 : drillEntry(depth(u), A));
  const [lx, ly, lw, lh] = [284, 186, 230, 202];
  // point geometry: two lips, each takes f/2 per revolution
  const kd = Math.min(150 / p.D, 60 / Math.max(A, 1e-6));
  const hwP = (p.D / 2) * kd;
  const cone = hwP / ts;
  const fp = Math.max(7, ((p.f / 2) * kd));
  const O = P(lx + lw / 2, ly + 54);
  const lip = (dy: number): Pt[] => [P(O.x - hwP, O.y + dy), P(O.x, O.y + cone + dy), P(O.x + hwP, O.y + dy)];
  const point = inset(lx, ly, lw, lh, 'Drill point: each lip cuts f/2', [
    poly([P(lx + 2, O.y), ...lip(0).reverse().slice(0, 0), P(O.x - hwP, O.y), P(O.x, O.y + cone), P(O.x + hwP, O.y), P(lx + lw - 2, O.y), P(lx + lw - 2, ly + lh - 40), P(lx + 2, ly + lh - 40)], 'work', { stroke: 'edge' }),
    poly([...lip(0), ...lip(fp).reverse()], 'chip', { stroke: 'force', w: 1 }),
    poly([...lip(fp), ...lip(2 * fp).reverse()], 'chip', { op: 0.45, stroke: 'edge', w: 0.6 }),
    line(lip(0), 'force', 1.6),
    axis(P(O.x, ly + 22), P(O.x, ly + lh - 40)),
    line(arcPts(O.x, O.y + cone, 26, -Math.PI / 2 - Math.atan(ts), -Math.PI / 2 + Math.atan(ts), 12), 'ink', 0.8),
    txt(O.x, O.y + cone - 34, `θ = ${fmt(p.point, 3)}°`, 'middle'),
    dim(P(O.x + hwP * 0.55, O.y + cone * 0.45), P(O.x + hwP * 0.55, O.y + cone * 0.45 + fp), -30, ''),
    txt(O.x + hwP * 0.55 + 34, O.y + cone * 0.45 + fp / 2 + 4, 'f/2', 'start'),
    txt(lx + 10, ly + lh - 23, `t₀ = (f/2)·sin(θ/2) = ${mm((p.f / 2) * Math.sin((p.point / 2) * DEG))}`, 'start'),
    txt(lx + 10, ly + lh - 9, `${fp > (p.f / 2) * kd + 0.01 ? 'feed enlarged, ' : ''}lip length D/(2 sin(θ/2))`, 'start', 'note'),
  ]);
  const Tq = (u: number) => sol.Torque_Nm * load(u);
  const torque = plotPanel([522, 186, 230, 202], 'Spindle torque over the depth', {
    series: [{ f: Tq, stroke: 'force', area: true }],
    yMax: sol.Torque_Nm,
    u: progress,
    xl: '0',
    xr: `${p.drillPath === 'point' ? 'l + A' : counted ? 'h + l + A' : 'h + l'} = ${mm(path)}`,
    yLabel: 'T',
    marks: sol.clear > 0 ? [[sol.clear / path, sol.clear / path > 0.16 && sol.clear / path < 0.9 ? 'surface' : '']] : [[A / path, 'A']],
    rows: [`T now ${fmt(Tq(progress), 3)} N·m, full ${fmt(sol.Torque_Nm, 3)}`, `P = T·ω = ${Pw(sol.Pc * load(progress))}`, `point enters: T ∝ (s/A)²`],
  });
  return {
    H,
    shapes: [clipTo(rect(0, 0, 278, H), g), ...merchantPanel(284, 8, 468, 170, { rake: p.rake, phi: sol.phiDeg, beta: sol.betaDeg, Fc: F(sol.Fc), t: progress * 14 }), ...point, ...torque],
    view: 'Drilling, section through the hole axis',
    scale: (f.schematic ? 'Drill diameter or depth not to scale' : 'To scale') + (p.nHoles > 1 ? `, hole 1 of ${p.nHoles} drawn` : ''),
    phase: s < 0 ? 'approach' : s < A ? 'point entering' : 'full-diameter drilling',
    hud: [...hud(p, sol), ...(p.nHoles > 1 || p.fRapid > 0 ? [['Time', `${fmt(sol.tm_s / 60, 4)} min per hole, ${fmt(sol.tAll_s / 60, 4)} min in all`] as [string, string]] : [])],
    stages: [
      ...(sol.clear > 0 ? [['Approach', sol.clear / path] as [string, number]] : []),
      ['Point entry', Math.min(1, (sol.clear + A) / path)],
      ['Full diameter', 1],
    ],
  };
}

// ───────────────────────────── milling ─────────────────────────────

/** Cutting force over two tooth pitches (sum of the chip thicknesses), scaled to the mean F_c of the solver. */
/** Cutting force over two tooth pitches in the full cut; the marker drops while the cutter enters or leaves the work. */
function forceWave(box_: readonly number[], p: MachParams, sol: MachSolution, rot: number, title: string, inWork: (q: number) => boolean): Shape[] {
  const pitch = TAU / p.zTeeth;
  const span = 2 * pitch;
  const mean = toothLoad(p, 0).mean;
  const peak = Math.max(...Array.from({ length: 121 }, (_, i) => toothLoad(p, (i / 120) * span).sum)) || 1;
  const r0 = Math.floor(rot / span) * span;
  const u = (rot - r0) / span;
  const Fn = (v: number) => (sol.Fc * toothLoad(p, r0 + v * span).sum) / (mean || 1);
  const now = toothLoad(p, rot, inWork);
  const FNow = (sol.Fc * now.sum) / (mean || 1);
  return plotPanel(box_, title, {
    series: [{ f: Fn, stroke: 'force', area: false }, { f: () => sol.Fc, stroke: 'muted', w: 1, dash: '4 3' }],
    yMax: (sol.Fc * peak) / (mean || 1),
    u,
    now: FNow,
    xl: '0',
    xr: '2 tooth pitches',
    yLabel: 'F_c(θ)',
    rows: [`${now.engaged} ${now.engaged === 1 ? 'tooth' : 'teeth'} in the cut, F ${F(FNow)}`, `mean ${F(sol.Fc)}, peak ${F((sol.Fc * peak) / (mean || 1))}`],
  });
}

/** Uncut chip of one tooth, magnified, with the true engagement angle ψ. */
function toothChip(p: MachParams, psi: number, title: string, thickest: string, sol: MachSolution): Shape[] {
  const [x, y, w, h] = PB;
  const R = clamp(Math.min(120 / Math.max(Math.sin(psi), 1e-3), 56 / Math.max(1 - Math.cos(psi), 1e-6)), 40, 900);
  const m = p.climb ? -1 : 1;
  const ySc = y + 92;
  const c = P(m > 0 ? x + 40 : x + w - 40, ySc - R);
  const yUc = ySc - R * (1 - Math.cos(psi));
  const kk = R / (p.D / 2);
  const fk = clamp(14 / Math.max(p.f * kk * (p.mode === 'end_milling' && psi > Math.PI / 2 ? 1 : Math.sin(psi)), 1e-9), 1, 1e9);
  const fP = Math.min(p.f * kk * fk, R * 0.4);
  const cPrev = P(c.x - m * fP, c.y);
  const onArc = (cc: Pt, th: number) => P(cc.x + m * R * Math.sin(th), cc.y + R * Math.cos(th));
  const chipPts = Array.from({ length: 41 }, (_, i) => onArc(c, (psi * i) / 40));
  const prevPts: Pt[] = [];
  for (let i = 60; i >= 0; i--) {
    const q = onArc(cPrev, (psi * 1.5 * i) / 60);
    if (q.y >= yUc - 0.01 && m * (q.x - c.x) >= 0) prevPts.push(q);
  }
  const span = (cc: Pt, a0: number, a1: number) => Array.from({ length: 41 }, (_, i) => onArc(cc, lerp(a0, a1, i / 40)));
  return inset(x, y, w, h, title, [
    clipTo(rect(x + 1, y + 18, w - 2, h - 54), [
      box(x - 10, yUc, w + 20, 80, 'work', { stroke: 'edge' }),
      poly([...chipPts, ...prevPts], 'chip', { stroke: 'force', w: 1.1 }),
      line(span(c, -0.15, psi * 1.6), 'edge', 1.1),
      line(span(cPrev, -0.15, psi * 1.6), 'muted', 0.8, { dash: '3 2' }),
      line([c, onArc(c, 0)], 'ink', 0.6, { dash: '6 3' }),
      line([c, onArc(c, psi)], 'ink', 0.6, { dash: '6 3' }),
      vec(onArc(c, psi * 0.5), P(onArc(c, psi * 0.5).x + m * 22 * Math.cos(psi * 0.5), onArc(c, psi * 0.5).y - 22 * Math.sin(psi * 0.5)), 'velocity', undefined, 1.2),
    ]),
    txt(onArc(c, psi).x + m * (psi < 1.4 ? 16 : 6), psi < 1.4 ? yUc + 17 : Math.max(yUc - 6, y + 32), `ψ = ${fmt(psi / DEG, 3)}°`, m > 0 ? 'start' : 'end'),
    txt(x + 10, y + h - 23, thickest, 'start'),
    txt(x + 10, y + h - 9, `l_c = ${mm(sol.approach)}, f per tooth enlarged ${fmt(fk, 2)}×`, 'start', 'note'),
  ]);
}

function milling(p: MachParams, sol: MachSolution, progress: number): MachDrawing {
  const revs = revolutions(p, sol);
  const f = millFrame(p, revs.vis, progress);
  const X = 380;
  const dx = X - f.xC;
  const nT = Math.min(24, p.zTeeth);
  const yBot = f.ySurfCut + 40;
  const stock = [P(f.x0, yBot), ...f.surface, P(f.x1, yBot)];
  const work: Shape[] = [
    box(f.x0 - 70, yBot, f.x1 - f.x0 + 140, 24, 'frame', { stroke: 'edge' }),
    ...Array.from({ length: Math.ceil((f.x1 - f.x0 + 140) / 46) }, (_, i) => box(f.x0 - 60 + i * 46, yBot + 8, 10, 16, 'bg', { stroke: 'edge', w: 0.6 })),
    box(f.x0 - 16, yBot - 26, 16, 26, 'die', { stroke: 'edge' }),
    box(f.x1, yBot - 26, 16, 26, 'die2', { stroke: 'edge' }),
    poly(stock, 'work', { stroke: 'edge', w: 1.1 }),
    line(f.surface.filter((q) => q.y >= f.ySurfCut - 0.01 && q.x <= f.xC), 'fresh', 2),
  ];
  const engaged = f.xC + f.A > f.x0 && f.xC < f.x1;
  const ang = f.angle;
  const right = f.x1 + dx; // right end of the part on the picture
  const exit = p.climb ? P(X, f.ySurfCut) : P(X + f.A, f.ySurfUncut);
  const dirOut = p.climb ? Math.PI + 0.3 : Math.atan2(-f.A, f.r - (f.ySurfCut - f.ySurfUncut));
  const g: Shape[] = [
    place(work, dx, 0),
    // arbor support hanging from the overarm of the horizontal machine
    poly([P(X - 46, -10), P(X + 46, -10), P(X + 40, 14), P(X + 21, 24), P(X + 17, f.yC), P(X - 17, f.yC), P(X - 21, 24), P(X - 40, 14)], 'frame', { stroke: 'edge' }),
    ...millingCutter(P(X, f.yC), f.r, ang, nT, p.climb),
    ...rotArrow(P(X, f.yC), f.r + 10, p.climb ? -2.4 : -0.7, p.climb ? -1.5 : -1.6),
    ...(engaged && progress < 0.999 ? commaChips(exit, dirOut, (-ang / 360) * nT / 6, { n: 6, speed: 60, size: 3.5, g: 50 }) : []),
    vec(P(X - 150, yBot + 36), P(X - 190, yBot + 36), 'velocity', `table feed ${fmt(sol.feedRate_mmmin, 4)} mm/min`, 1.6),
    ...(right > X + f.r + 34 ? [{ k: 'dim' as const, a: P(X + f.r + 30, f.ySurfUncut), b: P(X + f.r + 30, f.ySurfCut), off: 0.01, text: '' }, txt(X + f.r + 36, f.ySurfUncut - 8, `d = ${mm(p.d)}`, 'start')] : []),
    lead(P(X - f.r * 0.5, f.yC - f.r * 0.5), P(X - f.r - 60, 22), `Cutter Ø${fmt(p.D, 3)}, ${p.zTeeth} teeth`, 'end'),
    lead(P(Math.min(right - 12, W - 90), yBot - 9), P(clamp(right - 20, X + 60, W - 76), yBot + 40), 'Workpiece', 'start'),
    txt(X + f.r + 36, 26, p.climb ? 'Climb (down) milling' : 'Up (conventional) milling', 'start', 'title'),
    txt(X + f.r + 36, 40, p.climb ? 'teeth enter at the top: chip starts thick' : 'teeth enter at the finished surface: chip starts at zero', 'start', 'note'),
    ...scaleBar(W - 12, 66, f.k, 70),
  ];
  const chipPanel_ = toothChip(p, Math.acos(clamp(1 - (2 * p.d) / p.D, -1, 1)), `Uncut chip of one tooth, ${p.climb ? 'climb' : 'up'} milling`, `t_c = 2f√(d/D) = ${mm(sol.tcMill)}`, sol);
  return {
    H,
    shapes: [clipTo(rect(0, 0, W, PY - 4), g), ...merchant(p, sol, PA, progress * 14), ...chipPanel_, ...forceWave(PC, p, sol, (-ang * DEG) * (p.climb ? -1 : 1), 'Cutting force over the rotation', (q) => f.xC + f.r * q > f.x0 + 1e-6 && f.xC + f.r * q < f.x1)],
    view: `Side view of peripheral milling, ${p.climb ? 'climb' : 'up'} milling`,
    scale: f.schematic ? 'Length or depth of cut not to scale' : 'To scale',
    phase: progress < sol.approach / (p.Lcut + sol.approach) ? 'cutter entering' : 'milling',
    hud: hud(p, sol),
    stages: [
      ['Entry l_c', sol.approach / (p.Lcut + sol.approach)],
      ['Full cut', 1],
    ],
  };
}

/** End milling, seen from above: a right-hand cutter turns clockwise, so up and climb milling cut on opposite sides. */
function endMilling(p: MachParams, sol: MachSolution, progress: number): MachDrawing {
  const revs = revolutions(p, sol);
  const f = endMillFrame(p, revs.vis, progress);
  const { r, w } = f;
  const X = 290;
  const dx = X - f.xC;
  const sg = p.climb ? 1 : -1; // side of the stock on the picture: below for climb, above for up milling
  const body = 44;
  const yc = p.climb ? 34 + r : 30 + body + 2 * r;
  const Y = (q: number) => yc + sg * (r - q); // q = distance from the finished wall towards the uncut edge
  const yb = yc + sg * (r + body);
  const n = Math.min(12, p.zTeeth);
  const wall = f.front[0].x;
  const work: Shape[] = [
    box(f.x0 - 8, Math.min(yb, yb + sg * 12), f.x1 - f.x0 + 16, 12, 'die', { stroke: 'edge' }),
    poly([P(f.x0, yb), P(f.x0, Y(0)), ...f.front.map((q) => P(q.x, Y(q.y))), P(f.x1, Y(w)), P(f.x1, yb)], 'work', { stroke: 'edge', w: 1.1 }),
    ...(wall > f.x0 + 0.5 ? [line([P(f.x0, Y(0)), P(wall, Y(0))], 'fresh', 2)] : []),
  ];
  const reach = Math.sqrt(Math.max(0, r * r - (r - w) ** 2));
  const engaged = f.xC + r > f.x0 && f.xC < f.x1 && progress > 0.002 && progress < 0.998;
  const exit = p.climb ? P(X, Y(0)) : P(X + reach, Y(w));
  const yFeed = p.climb ? yc - r - 14 : yc + r + 14;
  const g: Shape[] = [
    place(work, dx, 0),
    ...millingCutter(P(X, yc), r, f.turn / DEG, n, true),
    ...rotArrow(P(X, yc), r * 0.5, p.climb ? -1.9 : 1.1, p.climb ? -0.7 : 2.3),
    ...(engaged ? commaChips(exit, p.climb ? Math.PI - 0.5 : 0.7, (f.turn / TAU) * (n / 4), { n: 5, speed: 46, size: 3.2, g: 0 }) : []),
    axis(P(X - r - 12, yc), P(X + r + 12, yc)),
    axis(P(X, yc - r - 8), P(X, yc + r + 8)),
    vec(P(X + r + 46, yFeed), P(X + r + 6, yFeed), 'velocity', undefined, 1.6),
    txt(X + r + 52, yFeed + 4, `table feed ${fmt(sol.feedRate_mmmin, 4)} mm/min`, 'start'),
    dim(P(X - r - 26, Y(0)), P(X - r - 26, Y(w)), 0.01, ''),
    txt(X - r - 34, (Y(0) + Y(w)) / 2 + 4, `w = ${mm(p.wMill)}`, 'end'),
    line([P(X - r - 34, Y(w)), P(X, Y(w))], 'muted', 0.8, { dash: '3 3' }),
  ];
  // section across the feed: axial depth d and radial depth w of the same cut
  const sx = p.climb ? 592 : 682;
  const ks = Math.min(f.k, 70 / Math.max(p.d, 1e-6), 60 / p.D);
  const rs = (p.D / 2) * ks;
  const ds = p.d * ks;
  const ws = p.wMill * ks;
  const top = 74;
  const wallX = sx + sg * rs; // the stock lies on the right for climb, on the left for up milling
  const outer = wallX + sg * 52;
  const edgeX = wallX - sg * ws;
  const low = top + ds + 30;
  const section: Shape[] = [
    poly([P(edgeX, top + ds), P(edgeX, low), P(outer, low), P(outer, top), P(wallX, top), P(wallX, top + ds)], 'work', { stroke: 'edge', w: 1.1 }),
    line([P(edgeX, top + ds), P(wallX, top + ds), P(wallX, top)], 'fresh', 2),
    box(sx - rs, top - 18, 2 * rs, ds + 18, 'steel', { cyl: 'y', stroke: 'edge', w: 1 }),
    ...Array.from({ length: 5 }, (_, i) => line([P(sx - rs, top - 18 + ((i + 1) * (ds + 18)) / 5), P(sx + rs, top - 18 + ((i + 0.35) * (ds + 18)) / 5)], 'edge', 0.8, { op: 0.6 })),
    box(sx - Math.min(rs, 14), 8, 2 * Math.min(rs, 14), top - 26, 'frame', { cyl: 'y', stroke: 'edge' }),
    axis(P(sx, 2), P(sx, low + 8)),
    dim(P(outer, top), P(outer, top + ds), sg * 14, ''),
    txt(outer + sg * 22, top + ds / 2 + 4, `d = ${mm(p.d)}`, sg > 0 ? 'start' : 'end'),
    dim(P(edgeX, low), P(wallX, low), 14 * (edgeX < wallX ? -1 : 1), ''),
    txt((edgeX + wallX) / 2, low + 28, `w = ${mm(p.wMill)}`, 'middle'),
    txt(sx, low + 46, 'Section across the feed', 'middle', 'note'),
  ];
  const D2 = sol.approach / (p.Lcut + 2 * sol.approach);
  return {
    H,
    shapes: [
      clipTo(rect(0, 0, 520, PY - 4), g),
      txt(10, 14, p.climb ? 'Climb (down) milling: chip starts thick' : 'Up (conventional) milling: chip starts at zero', 'start', 'title'),
      clipTo(rect(520, 0, W - 520, PY - 4), section),
      ...merchant(p, sol, PA, progress * 14),
      ...toothChip(p, f.psi, `Uncut chip of one tooth, ${p.climb ? 'climb' : 'up'} milling`, `thickest chip ${p.wMill >= p.D / 2 ? 'f' : 'f·sin ψ'} = ${mm(sol.tcMill)}`, sol),
      ...forceWave(PC, p, sol, f.turn, 'Cutting force over the rotation', (q) => f.xC + r * q > f.x0 + 1e-6 && f.xC + r * q < f.x1),
    ],
    view: `Plan view of end milling, ${p.climb ? 'climb' : 'up'} milling`,
    scale: f.lengthToScale ? 'To scale' : 'Length of cut not to scale',
    phase: 'end milling',
    hud: hud(p, sol),
    stages: [
      ['Approach l_c', D2],
      ['Cut l', (p.Lcut + sol.approach) / (p.Lcut + 2 * sol.approach)],
      ['Overtravel l_c', 1],
    ],
  };
}

function faceMilling(p: MachParams, sol: MachSolution, progress: number): MachDrawing {
  const revs = revolutions(p, sol);
  const f = faceMillFrame(p, revs.vis, progress);
  const X = 380;
  const dx = X - f.xMill;
  const n = Math.min(24, p.zTeeth);
  const yBot = f.yCut + 36;
  const xF = clamp(f.xMill + f.R * Math.cos(f.half), f.x0, f.x1);
  const work: Shape[] = [
    box(f.x0 - 70, yBot, f.x1 - f.x0 + 140, 22, 'frame', { stroke: 'edge' }),
    box(f.x0 - 16, yBot - 24, 16, 24, 'die', { stroke: 'edge' }),
    box(f.x1, yBot - 24, 16, 24, 'die2', { stroke: 'edge' }),
    poly([P(f.x0, yBot), P(f.x0, xF > f.x0 ? f.yCut : f.yUncut), ...(xF > f.x0 ? [P(xF, f.yCut), P(xF, f.yUncut)] : []), P(f.x1, xF >= f.x1 ? f.yCut : f.yUncut), P(f.x1, yBot)], 'work', { stroke: 'edge', w: 1.1 }),
    ...(xF > f.x0 ? [line([P(f.x0, f.yCut), P(xF, f.yCut)], 'fresh', 2)] : []),
  ];
  const yb = f.yCut - 6;
  const ins: Shape[] = [];
  for (let i = 0; i < n; i++) {
    const th = f.theta + (TAU * i) / n;
    if (Math.sin(th) <= 0) continue;
    const xi = X + f.R * Math.cos(th);
    ins.push(box(xi - 4, yb - 2, 8, 8, 'brass', { stroke: 'edge', w: 0.8 }));
  }
  const cutting = f.xMill + f.R > f.x0 && f.xMill - f.R * Math.cos(f.half) < f.x1;
  const g: Shape[] = [
    place(work, dx, 0),
    box(X - 18, -10, 36, yb - 38 + 10, 'frame', { cyl: 'x', stroke: 'edge' }),
    poly([P(X - f.R + 2, yb - 40), P(X + f.R - 2, yb - 40), P(X + f.R, yb - 2), P(X - f.R, yb - 2)], 'steel', { cyl: 'x', stroke: 'edge' }),
    ...ins,
    axis(P(X, 0), P(X, yBot + 20)),
    ...(cutting && progress < 0.999 ? commaChips(P(X + f.R * Math.cos(f.half), f.yUncut - 2), -0.5, revs.vis * progress * n / 5, { n: 5, speed: 50, size: 3.2, g: 50 }) : []),
    vec(P(X - 120, yBot + 34), P(X - 160, yBot + 34), 'velocity', `table feed ${fmt(sol.feedRate_mmmin, 4)} mm/min`, 1.6),
    ...(f.x1 + dx > X + f.R + 38 ? [{ k: 'dim' as const, a: P(X + f.R + 34, f.yUncut), b: P(X + f.R + 34, f.yCut), off: 0.01, text: '' }, txt(X + f.R + 40, f.yUncut - 8, `d = ${mm(p.d)}`, 'start')] : []),
    lead(P(X - f.R + 10, yb - 30), P(X - f.R - 50, 26), `Face mill Ø${fmt(p.D, 3)}, ${p.zTeeth} inserts`, 'end'),
    ...scaleBar(W - 12, 40, f.k, 70),
  ];
  // plan view: cutter over the width of cut, arcs of the feed marks behind it
  const [x, y, w, h] = PB;
  const kp = Math.min(82 / p.D, 82 / p.wMill);
  const Rp = (p.D / 2) * kp;
  const c = P(x + w / 2 - 10, y + 65);
  const halfW = (p.wMill / 2) * kp;
  const s = (f.xMill - f.x0) / f.k; // mm travelled by the centre past the start edge
  const xs0 = c.x - s * kp; // start edge of the part
  const xs1 = xs0 + p.Lcut * kp;
  const spacing = Math.max(5, p.f * p.zTeeth * kp);
  const arcs: Shape[] = [];
  for (let xc = c.x - Math.max(0, Math.floor((c.x - xs0 + Rp) / spacing)) * spacing; xc <= c.x + 0.01; xc += spacing) {
    if (xc < c.x - 0.01) arcs.push(line(arcPts(xc, c.y, Rp, -f.half - 0.08, f.half + 0.08, 14), 'shade', 0.7, { op: 0.7 }));
  }
  const xCutP = Math.min(xs1, c.x + Rp * Math.cos(f.half));
  const plan = inset(x, y, w, h, 'Plan view, width of cut w', [
    clipTo(rect(x + 1, y + 18, w - 2, h - 54), [
      box(xs0, c.y - halfW, Math.max(0, xs1 - xs0), 2 * halfW, 'work', { stroke: 'edge' }),
      ...(xCutP > xs0 ? [box(xs0, c.y - halfW, xCutP - xs0, 2 * halfW, 'fresh', { stroke: 'edge' })] : []),
      clipTo(rect(xs0, c.y - halfW, Math.max(0, xCutP - xs0), 2 * halfW), arcs),
      circ(c, Rp, 'steel', { stroke: 'edge', op: 0.55 }),
      ...Array.from({ length: n }, (_, i) => {
        const th = f.theta + (TAU * i) / n;
        return circ(P(c.x + Rp * Math.cos(th), c.y + Rp * Math.sin(th)), 2.6, 'brass', { stroke: 'edge', w: 0.6 });
      }),
      ...rotArrow(c, Rp * 0.55, -1.2, 0.2),
      line([c, P(c.x + Rp * Math.cos(f.half), c.y + Rp * Math.sin(f.half))], 'ink', 0.6, { dash: '3 2' }),
      line([c, P(c.x + Rp * Math.cos(f.half), c.y - Rp * Math.sin(f.half))], 'ink', 0.6, { dash: '3 2' }),
      vec(P(c.x - 30, y + 30), P(c.x + 2, y + 30), 'velocity', undefined, 1.3),
    ]),
    txt(x + 10, y + h - 23, `w = ${mm(p.wMill)}, engaged arc ${fmt((2 * f.half) / DEG, 3)}°`, 'start'),
    txt(x + 10, y + h - 9, `feed marks ${spacing > p.f * p.zTeeth * kp + 0.01 ? 'enlarged' : 'to scale'}, cutter relative to work`, 'start', 'note'),
  ]);
  const D2 = sol.approach / (p.Lcut + 2 * sol.approach);
  return {
    H,
    shapes: [clipTo(rect(0, 0, W, PY - 4), g), ...merchant(p, sol, PA, progress * 14), ...plan, ...forceWave(PC, p, sol, f.theta, 'Cutting force over the rotation', (q) => f.xMill + f.R * q > f.x0 + 1e-6 && f.xMill + f.R * q < f.x1)],
    view: 'Face milling, front view and plan view',
    scale: f.schematic ? 'Length or depth of cut not to scale' : 'To scale',
    phase: 'face milling',
    hud: hud(p, sol),
    stages: [
      ['Approach D/2', D2],
      ['Cut l', (p.Lcut + sol.approach) / (p.Lcut + 2 * sol.approach)],
      ['Overtravel D/2', 1],
    ],
  };
}

// ───────────────────────────── broaching ─────────────────────────────

/**
 * Lower edge of a broach, teeth pointing down, from the rear end to the leading end. `tips` run from the rear (deepest) to the
 * front; the gullet bottoms lie on one root line, so the teeth grow by the rise per tooth.
 */
export function broachEdge(tips: Pt[], sp: number, yRoot: number, xRear: number, xFront: number): Pt[] {
  const land = sp * 0.26;
  const r = sp * 0.22;
  const out: Pt[] = [P(xRear, yRoot)];
  tips.forEach((t, i) => {
    const next = tips[i + 1];
    out.push(P(t.x - land, t.y - land * 0.05), t, P(t.x - (t.y - yRoot - r) * 0.12, yRoot + r));
    out.push(...arcPts(t.x + r * 0.9, yRoot + r, r, Math.PI, TAU, 8));
    if (!next) out.push(P(Math.min(xFront, t.x + sp * 0.6), yRoot));
  });
  out.push(P(xFront, yRoot));
  return out;
}

function broaching(p: MachParams, sol: MachSolution, progress: number): MachDrawing {
  const f = broachFrame(p, sol, progress);
  const sp = f.spacing;
  const tips = [...f.teeth].reverse().map((t) => P(t.x, f.ySurf + t.depth));
  const yRoot = f.ySurf + f.teeth[0].depth - Math.max(sp * 0.5, f.rise * 2);
  const yTopB = yRoot - 30;
  const edge = broachEdge(tips, sp, yRoot, f.xB, f.xB + f.len);
  const body = [P(f.xB, yTopB), P(f.xB + f.len, yTopB), ...edge.slice().reverse()];
  const chips: Shape[] = [];
  for (const t of f.teeth) {
    const cut = clamp(Math.min(t.x, f.xPartR) - f.xPartL, 0, f.xPartR - f.xPartL);
    if (cut <= 0) continue;
    const rMax = sp * 0.18;
    const rr = Math.min(rMax, 1 + Math.sqrt((cut * f.rise) / Math.PI) * 0.4);
    const cc = P(t.x + sp * 0.2, yRoot + sp * 0.22);
    chips.push(line(Array.from({ length: 22 }, (_, i) => {
      const a = (i / 21) * 3 * Math.PI;
      const r = rr * (1 - i / 26);
      return P(cc.x + r * Math.cos(a), cc.y + r * Math.sin(a));
    }), 'chip', 1.4));
  }
  const yBot = f.ySurf + 64;
  const stock = [P(f.xPartL, yBot), ...f.surface, P(f.xPartR, yBot)];
  const xV = clamp(f.xB + 40, 40, 600);
  const xPull = clamp(f.xB + f.len + 50, 60, 700);
  const g: Shape[] = [
    box(f.xPartL - 30, yBot, f.xPartR - f.xPartL + 78, 18, 'die', { stroke: 'edge' }),
    box(f.xPartR, f.ySurf + 42, 20, yBot - f.ySurf - 42, 'die2', { stroke: 'edge' }),
    poly(stock, 'work', { stroke: 'edge', w: 1.1 }),
    box(f.xB - 500, yTopB + 6, 500, 20, 'steel', { cyl: 'x', stroke: 'edge' }),
    box(f.xB + f.len, yTopB + 4, 600, 24, 'steel', { cyl: 'x', stroke: 'edge' }),
    poly(body, 'steel', { stroke: 'edge', w: 1.1 }),
    ...chips,
    vec(P(xPull, yTopB + 16), P(xPull + 44, yTopB + 16), 'force', 'pull', 2.2),
    vec(P(xV, yTopB - 12), P(xV + 40, yTopB - 12), 'velocity', undefined, 1.6),
    txt(xV + 46, yTopB - 8, `V = ${fmt(p.Vbroach, 3)} m/min`, 'start'),
    lead(P(f.xPartL + 20, f.ySurf + 40), P(f.xPartL - 40, f.ySurf + 84), 'Workpiece', 'end'),
    lead(P(f.xPartR + 10, f.ySurf + 52), P(f.xPartR + 70, f.ySurf + 84), 'Stop takes the pull', 'start'),
    { k: 'dim', a: P(f.xPartL, yBot + 18), b: P(f.xPartR, yBot + 18), off: -10, text: `l = ${mm(p.Lcut)}` },
  ];
  // tooth detail at the pitch scale, rise enlarged
  const [x, y, w, h] = PB;
  const kp = 76 / p.pitch;
  const pp = p.pitch * kp;
  const rp = Math.max(6, p.f * kp);
  const ys = y + 78;
  const t1 = x + 104;
  const dTips = [P(t1 - pp, ys + 2 * rp), P(t1, ys + rp), P(t1 + pp, ys)];
  const dRoot = ys - pp * 0.5;
  const dEdge = broachEdge(dTips, pp, dRoot, x - 4, x + w + 4);
  const detail = inset(x, y, w, h, 'Teeth: pitch and rise per tooth', [
    clipTo(rect(x + 1, y + 18, w - 2, h - 54), [
      poly([P(x, ys + 60), P(x, ys + 2 * rp), P(t1 - pp, ys + 2 * rp), P(t1 - pp, ys + rp), P(t1, ys + rp), P(t1, ys), P(x + w, ys), P(x + w, ys + 60)], 'work', { stroke: 'edge' }),
      poly([P(x - 4, y + 10), P(x + w + 4, y + 10), ...dEdge.slice().reverse()], 'steel', { stroke: 'edge' }),
      line([dTips[1], P(dTips[1].x, dRoot - 4)], 'ink', 0.6, { dash: '3 2' }),
    ]),
    { k: 'dim', a: P(t1, dRoot - 8), b: P(t1 + pp, dRoot - 8), off: 0.01, text: `p = ${mm(p.pitch)}` },
    { k: 'dim', a: P(t1 + 8, ys), b: P(t1 + 8, ys + rp), off: -0.01, text: '' },
    txt(t1 + 14, ys + rp + 2, `rise ${mm(p.f)}`, 'start'),
    txt(x + 10, y + h - 23, `${sol.teeth} teeth × ${mm(p.f)} = d = ${mm(p.d)}`, 'start'),
    txt(x + 10, y + h - 9, `rise enlarged ${fmt(rp / (p.f * kp), 2)}× against the pitch`, 'start', 'note'),
  ]);
  const stroke = sol.teeth * p.pitch + p.Lcut;
  const F1 = sol.Fc / Math.max(1, sol.engaged);
  const nAt = (u: number) => broachTeethInCut(p, sol.teeth, u * stroke);
  const nMax = Math.max(1, ...Array.from({ length: 161 }, (_, i) => nAt(i / 160)));
  const force = plotPanel(PC, 'Teeth in the cut over the stroke', {
    series: [{ f: nAt, stroke: 'force', area: true }],
    yMax: nMax,
    u: progress,
    xl: '0',
    xr: `n·p + l = ${mm(stroke)}`,
    yLabel: 'n',
    rows: [`${nAt(progress)} teeth cut, F = n·F₁ = ${F(nAt(progress) * F1)}`, `F₁ = u_t·w·f = ${F(F1)} per tooth`],
  });
  return {
    H,
    shapes: [clipTo(rect(0, 0, W, PY - 4), g), ...merchant(p, sol, PA, progress * 20), ...detail, ...force],
    view: 'Side view of surface broaching',
    scale: `Rise per tooth enlarged ${fmt(f.riseScale, 2)}×${f.nVis < sol.teeth ? `, ${f.nVis} of ${sol.teeth} teeth drawn` : ''}`,
    phase: 'broaching',
    hud: [
      ['Cutting speed V', `${fmt(p.Vbroach, 3)} m/min`],
      ['MRR', `${fmt(sol.MRR_mm3min / 1000, 4)} cm³/min`],
      ['Force, power', `${F(sol.Fc)} (⌊l/p⌋ = ${sol.engaged} teeth), ${Pw(sol.Pc)}`],
      ['Stroke', `${mm(stroke, 4)} in ${fmt(sol.tm_s, 3)} s`],
    ],
    stages: [
      ['Entering', Math.min(p.Lcut, (sol.teeth - 1) * p.pitch) / stroke],
      [p.Lcut >= (sol.teeth - 1) * p.pitch ? 'All teeth cutting' : 'Steady', Math.max(p.Lcut, (sol.teeth - 1) * p.pitch) / stroke],
      ['Leaving', ((sol.teeth - 1) * p.pitch + p.Lcut) / stroke],
      ['Clear', 1],
    ],
  };
}

// ───────────────────────────── economics ─────────────────────────────

/** Turns of the spindle in the speed study: the speed rises along the pass from 0.45 V_cost to 1.45 V_prod (∫N dt, scaled). */
export function sweepTurns(p: MachParams, sol: MachSolution, e: EconInputs, progress: number): number {
  const n = p.n_taylor;
  const V0 = (p.C_taylor / Math.pow((1 / n - 1) * (e.tc + e.Ct / e.Co), n)) * 0.45;
  const V1 = (p.C_taylor / Math.pow((1 / n - 1) * e.tc, n)) * 1.45;
  return revolutions(p, sol).vis * ((V0 * progress + ((V1 - V0) * progress * progress) / 2) / ((V0 + V1) / 2));
}

function economics(p: MachParams, sol: MachSolution, progress: number, e: EconInputs): MachDrawing {
  const n = p.n_taylor;
  const Tc = (1 / n - 1) * (e.tc + e.Ct / e.Co);
  const Vc = p.C_taylor / Math.pow(Tc, n);
  const Tp = (1 / n - 1) * e.tc;
  const Vp = p.C_taylor / Math.pow(Tp, n);
  const V0 = Vc * 0.45;
  const V1 = Vp * 1.45;
  const Vu = (u: number) => lerp(V0, V1, u);
  const tm = (V: number) => (Math.PI * p.D * p.Lcut) / (1000 * p.f * V);
  const life = (V: number) => Math.pow(p.C_taylor / V, 1 / n);
  const cost = (V: number) => e.Co * e.tl + e.Co * tm(V) + (e.Co * e.tc + e.Ct) * (tm(V) / life(V));
  const time = (V: number) => e.tl + tm(V) + e.tc * (tm(V) / life(V));
  const V = Vu(progress);
  const N = (1000 * V) / (Math.PI * p.D);
  const f = turnFrame(p, progress, { maxR: 44, maxLen: 200, xFace: 64 });
  const turns = sweepTurns(p, sol, e, progress);
  const g: Shape[] = [
    axis(P(20, cy), P(370, cy)),
    ...chuck(f.xFace, cy, f.R0 + 20, f.R0, turns * 360),
    box(f.xFace, cy - f.R0, f.xTool - f.xFace, 2 * f.R0, 'work', { cyl: 'x', stroke: 'edge' }),
    box(f.xTool, cy - f.Rf, f.xStart - f.xTool, 2 * f.Rf, 'fresh', { cyl: 'x', stroke: 'edge' }),
    ...chalk(f.xFace + 20, f.xTool, f.R0, turns),
    ...tailstock(f.xStart, cy, 12),
    ...latheTool(P(f.xTool, cy + f.Rf), { square: true }),
    ...(progress > 0.005 && progress < 0.999 ? helicalChip(P(f.xTool + 3, cy + f.Rf + 3), 0.42, turns, { len: 44, r: 5, w: 2 }) : []),
    txt(20, 24, `V = ${fmt(V, 3)} m/min, N = ${fmt(N, 4)} rpm`, 'start', 'title'),
    txt(20, 40, 'speed raised along the pass (speed study)', 'start', 'note'),
  ];
  const Cmax = Math.max(cost(V0), cost(V1)) * 1.08;
  const costPanel = plotPanel([380, 8, 372, 224], 'Cost per part over the cutting speed', {
    series: [
      { f: (u) => cost(Vu(u)), stroke: 'force', w: 2 },
      { f: (u) => e.Co * (e.tl + tm(Vu(u))), stroke: 'velocity', dash: '5 3' },
      { f: (u) => (e.Co * e.tc + e.Ct) * (tm(Vu(u)) / life(Vu(u))), stroke: 'heat', dash: '2 2' },
      { f: () => e.Co * e.tl, stroke: 'muted', w: 1 },
    ],
    yMax: Cmax,
    u: progress,
    xl: `${fmt(V0, 3)} m/min`,
    xr: `${fmt(V1, 3)} m/min`,
    yLabel: '$/part',
    band: [(Vc - V0) / (V1 - V0), (Vp - V0) / (V1 - V0)],
    marks: [
      [(Vc - V0) / (V1 - V0), 'V_cost'],
      [(Vp - V0) / (V1 - V0), 'V_prod'],
    ],
    rows: [`C_p = ${fmt(cost(V), 3)} $ (min ${fmt(cost(Vc), 3)} $ at ${fmt(Vc, 3)} m/min)`, 'red total, blue machining + handling, orange tool, grey handling'],
  });
  const Tmax = Math.max(time(V0), time(V1)) * 1.08;
  const timePanel = plotPanel(PC, 'Time per part', {
    series: [{ f: (u) => time(Vu(u)), stroke: 'velocity', w: 1.8 }],
    yMax: Tmax,
    u: progress,
    xl: 'V',
    xr: '',
    yLabel: 'min/part',
    band: [(Vc - V0) / (V1 - V0), (Vp - V0) / (V1 - V0)],
    rows: [`T_p = ${fmt(time(V), 3)} min (min ${fmt(time(Vp), 3)} at V_prod)`],
  });
  // ideal roughness: cusps of the nose radius at feed f (heights exaggerated against the feed)
  const [x, y, w, h] = PA;
  const Rt = (p.f * p.f) / (8 * e.rNose);
  const fk = 40 / p.f;
  const ek = 16 / Math.max(Rt * fk, 1e-12);
  const cxp = x + w / 2 - 6;
  const yv = y + 76;
  const cusp: Pt[] = [];
  for (let i = -2; i <= 2; i++)
    for (let j = 0; j <= 12; j++) {
      const sx = -p.f / 2 + (p.f * j) / 12;
      const z = e.rNose - Math.sqrt(Math.max(0, e.rNose * e.rNose - sx * sx));
      cusp.push(P(cxp + (i * p.f + sx) * fk, yv - z * fk * ek));
    }
  const yPk = yv - Rt * fk * ek;
  const finish = inset(x, y, w, h, 'Ideal surface: nose radius and feed', [
    poly([...cusp, P(cusp[cusp.length - 1].x, y + h - 40), P(cusp[0].x, y + h - 40)], 'fresh', { stroke: 'edge' }),
    { k: 'dim', a: P(cxp - (p.f / 2) * fk, yPk), b: P(cxp + (p.f / 2) * fk, yPk), off: 10, text: `f = ${mm(p.f)}` },
    { k: 'dim', a: P(cxp + 2.5 * p.f * fk, yPk), b: P(cxp + 2.5 * p.f * fk, yv), off: -10, text: '' },
    txt(cxp + 2.5 * p.f * fk + 4, yPk - 8, 'R_t', 'start'),
    txt(x + 10, y + h - 23, `R_t = f²/8R = ${fmt(Rt * 1000, 3)} µm, R_a ≈ ${fmt((Rt * 1000) / 4, 3)} µm`, 'start'),
    txt(x + 10, y + h - 9, `R = ${mm(e.rNose)}, heights exaggerated ${fmt(ek, 2)}×`, 'start', 'note'),
  ]);
  return {
    H,
    shapes: [clipTo(rect(0, 0, 376, PY - 4), g), ...costPanel, ...finish, ...taylorEcon(PB, p, V, Vc, Vp), ...timePanel],
    view: 'Machining economics: one pass while the speed is swept',
    scale: 'Schematic plan view, curves from the Taylor model',
    phase: V < Vc ? 'below the minimum-cost speed' : V <= Vp ? 'high-efficiency range' : 'above the maximum-production speed',
    hud: [
      ['Cutting speed now', `${fmt(V, 3)} m/min`],
      ['Tool life T', `${fmt(life(V), 3)} min, ${fmt(life(V) / tm(V), 3)} parts per edge`],
      ['Cost, time per part', `${fmt(cost(V), 3)} $, ${fmt(time(V), 3)} min`],
      ['High-efficiency range', `${fmt(Vc, 3)} to ${fmt(Vp, 3)} m/min`],
    ],
    stages: [
      ['Below V_cost', (Vc - V0) / (V1 - V0)],
      ['High-efficiency range', (Vp - V0) / (V1 - V0)],
      ['Above V_prod', 1],
    ],
  };
}

function taylorEcon(box_: readonly number[], p: MachParams, V: number, Vc: number, Vp: number): Shape[] {
  const [x, y, w, h] = box_;
  const gx = x + 30;
  const gw = w - 44;
  const gy = y + 24;
  const gh = h - 60;
  const v0 = Vc * 0.45;
  const v1 = Vp * 1.45;
  const T = (v: number) => Math.pow(p.C_taylor / v, 1 / p.n_taylor);
  const lt0 = Math.log10(T(v1));
  const lt1 = Math.log10(T(v0));
  const X = (v: number) => gx + (gw * (Math.log10(v) - Math.log10(v0))) / (Math.log10(v1) - Math.log10(v0));
  const Y = (t: number) => gy + gh - (gh * (Math.log10(t) - lt0)) / (lt1 - lt0 || 1);
  return inset(x, y, w, h, 'Tool life V·Tⁿ = C, log–log', [
    box(X(Vc), gy, X(Vp) - X(Vc), gh, 'velocity', { op: 0.1 }),
    line([P(gx, gy - 4), P(gx, gy + gh), P(gx + gw, gy + gh)], 'ink', 1),
    line([P(X(v0), Y(T(v0))), P(X(v1), Y(T(v1)))], 'velocity', 1.7),
    line([P(X(V), gy + gh), P(X(V), Y(T(V)))], 'force', 0.8, { dash: '2 2' }),
    circ(P(X(V), Y(T(V))), 3.4, 'force', { stroke: 'bg', w: 1 }),
    txt(gx - 4, gy + 2, 'T', 'end', 'note'),
    txt(gx + gw, gy + gh + 11, 'V', 'end', 'note'),
    txt(x + 10, y + h - 9, `T = ${fmt(T(V), 3)} min; T_cost = ${fmt(T(Vc), 3)}, T_prod = ${fmt(T(Vp), 3)}`, 'start'),
  ]);
}

// ───────────────────────────── all operations ─────────────────────────────

export function machiningDrawing(p: MachParams, sol: MachSolution, progress: number, e: EconInputs): MachDrawing {
  switch (p.mode) {
    case 'passes':
      return passTurning(p, sol, progress);
    case 'taper':
      return taper(p, sol, progress);
    case 'facing':
      return facing(p, sol, progress);
    case 'grooving':
      return grooving(p, sol, progress);
    case 'threading':
      return threading(p, sol, progress);
    case 'boring':
      return boring(p, sol, progress);
    case 'drilling':
      return drilling(p, sol, progress);
    case 'milling':
      return milling(p, sol, progress);
    case 'end_milling':
      return endMilling(p, sol, progress);
    case 'face_milling':
      return faceMilling(p, sol, progress);
    case 'broaching':
      return broaching(p, sol, progress);
    case 'economics':
      return economics(p, sol, progress, e);
    default:
      return turning(p, sol, progress);
  }
}
