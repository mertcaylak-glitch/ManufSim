/** Technical drawings of the time-dependent tests: rotating-beam fatigue and creep. Pure, no React. */
import { strainColor, strainScale } from '../../core/colormap';
import { fmt, pow10 } from '../../core/format';
import { arcPts, type Pt } from '../../core/geometry2d';
import { clamp, linspace } from '../../core/numeric';
import type { Fill, Shape } from '../../core/shapes';
import { DEG, P, TAU, axis, box, circ, clipTo, dim, inset, lead, line, poly, rotArrow, txt, vec } from '../../core/tech';
import { ENG, TRUE, cross, dot, force, logTicks, plot, stress, trace, type TestDrawOpts, type TestDrawing } from './plot';
import { FATIGUE_END, HOURGLASS, creepFrame, creepRate, creepStrain, fatigueFrame, hourglassRadius, neckState, type CreepParams } from './scene';

const cycles = (N: number) => (N >= 1e4 ? `${fmt(N / Math.pow(10, Math.floor(Math.log10(N))), 3)}×${pow10(Math.floor(Math.log10(N)))}` : fmt(N, 3));

// ───────────────────────────── fatigue ─────────────────────────────

export interface FatigueData {
  N1: number;
  S1: number;
  N2: number;
  S2: number;
  Se: number;
  Sq: number;
  Nf: number;
  finite: boolean;
  /** Left end of the S–N axis (log10). */
  x0: number;
}

/** Visible stretches (front half) of a line drawn round a bar at angles a0..a1 measured from the top. */
function frontArcs(x: number, cy: number, r: number, a0: number, a1: number): Pt[][] {
  const out: Pt[][] = [];
  let cur: Pt[] = [];
  for (const a of linspace(a0, a1, 40)) {
    if (Math.sin(a) > 0) cur.push(P(x + (Math.sin(a) > 0 ? 0 : 0), cy - r * Math.cos(a)));
    else if (cur.length) {
      out.push(cur);
      cur = [];
    }
  }
  if (cur.length) out.push(cur);
  return out;
}

export function fatigueDrawing(q: FatigueData, progress: number, o: TestDrawOpts): TestDrawing {
  const xNf = Math.log10(q.Nf);
  const xEnd = q.finite ? xNf : Math.max(Math.log10(q.N2), xNf) + 1;
  const f = fatigueFrame(q.x0, xEnd, q.finite, progress);
  const cy = 88;
  const xc = 352;
  const { rMin, half } = HOURGLASS;
  const rAt = (x: number) => hourglassRadius(x - xc);
  const xs = linspace(xc - half - 10, xc + half + 10, 61);
  const th = f.deg * DEG;
  const metal: Fill = o.work === 'hot' ? '#d9773a' : o.work;
  const g: Shape[] = [];
  const body = (x0: number, x1: number): Shape[] => {
    const pts = xs.filter((x) => x >= x0 - 0.01 && x <= x1 + 0.01);
    const out: Shape[] = [poly([...pts.map((x) => P(x, cy - rAt(x))), ...pts.map((x) => P(x, cy + rAt(x))).reverse()], metal, { stroke: 'edge', w: 1.1, cyl: 'x' })];
    // axial lines scribed on the specimen turn with it
    for (let i = 0; i < 8; i++) {
      const a = th + (i * TAU) / 8;
      if (Math.sin(a) > 0.05) out.push(line(pts.map((x) => P(x, cy - rAt(x) * Math.cos(a))), i === 0 ? 'accent' : 'edge', i === 0 ? 1.8 : 0.8, { op: i === 0 ? 1 : 0.45 }));
    }
    return out;
  };
  // crack at the smallest section: a segment of depth a from the origin, origin turns with the specimen
  const crackLines = (): Shape[] => {
    if (f.crack <= 0) return [];
    const aD = f.crack * 2 * rMin;
    const phiC = Math.acos(clamp(1 - aD / rMin, -1, 1));
    const a0 = th + Math.PI * 0.9;
    const open = 0.9 + 0.7 * Math.max(0, -Math.cos(a0));
    return frontArcs(xc, cy, rMin, a0 - phiC, a0 + phiC).map((seg) => line(seg.map((p, i) => P(p.x + (i % 2 ? 0.8 : -0.8), p.y)), 'crack', 1.3 + open));
  };
  const gap = f.gap;
  if (gap > 0) {
    g.push(...body(xc - half - 10, xc - 0.5), { k: 'group', tf: `translate(${gap} 3)`, shapes: body(xc + 0.5, xc + half + 10) });
    g.push(line([P(xc, cy - rMin), P(xc + 1, cy), P(xc - 1, cy + rMin)], 'edge', 1.2));
  } else g.push(...body(xc - half - 10, xc + half + 10), ...crackLines());
  // spindles in their housings, outer supports, motor
  const housing = (x0: number, x1: number, dy: number): Shape[] => [
    box(x0, cy - 34 + dy, x1 - x0, 68, 'steel', { cyl: 'x', stroke: 'edge', w: 1.1 }),
    box(x0 + 6, cy - 34 + dy, 14, 68, 'frame', { stroke: 'edge', w: 0.8 }),
    box(x1 - 20, cy - 34 + dy, 14, 68, 'frame', { stroke: 'edge', w: 0.8 }),
    ...linspace(0, 5, 6).map((i) => th + (i * TAU) / 6).filter((a) => Math.sin(a) > 0.1).map((a) => line([P(x0 + 24, cy - 30 * Math.cos(a) + dy), P(x1 - 24, cy - 30 * Math.cos(a) + dy)], 'edge', 0.8, { op: 0.4 })),
  ];
  const xa = xc - half - 10;
  const xb = xc + half + 10;
  g.push(...housing(xa - 150, xa, 0));
  g.push({ k: 'group', tf: `translate(${gap} ${gap > 0 ? 3 : 0})`, shapes: housing(xb, xb + 150, 0) });
  for (const x of [xa - 132, xb + 132]) g.push(poly([P(x - 18, cy + 34), P(x + 18, cy + 34), P(x + 26, cy + 74), P(x - 26, cy + 74)], 'die', { stroke: 'edge', w: 1.1 }), circ(P(x, cy + 34), 4, 'steel', { stroke: 'edge' }));
  g.push(box(4, cy - 26, 40, 52, 'frame', { stroke: 'edge', w: 1.1 }), box(44, cy - 7, 12, 14, 'steel', { cyl: 'x', stroke: 'edge' }), txt(24, cy + 40, 'Motor', 'middle', 'note'));
  // yoke on the inner bearings carries the weight: constant moment between them
  const yk = cy + 60;
  for (const x of [xa - 12, xb + 12]) g.push(line([P(x, cy + 34), P(x, yk)], 'edge', 2));
  g.push(line([P(xa - 12, yk), P(xb + 12, yk)], 'edge', 2.4), line([P(xc, yk), P(xc, yk + 10)], 'edge', 2), box(xc - 26, yk + 10, 52, 20, 'frame', { stroke: 'edge', w: 1.1 }));
  if (gap === 0) g.push(vec(P(xc + 40, yk + 2), P(xc + 40, yk + 32), 'force', undefined, 2.2), txt(xc + 48, yk + 24, 'W', 'start', 'title'));
  g.push(axis(P(48, cy), P(720, cy)));
  g.push(...rotArrow(P(xa - 75, cy), 46, -2.3, -0.9));
  // bending moment: rises over the outer spans, constant between the inner bearings
  const ym = 186;
  const mx = [xa - 132, xa - 12, xb + 12, xb + 132];
  g.push(poly([P(mx[0], ym), P(mx[1], ym - 18), P(mx[2], ym - 18), P(mx[3], ym)], 'force', { op: 0.12 }), line([P(mx[0], ym), P(mx[1], ym - 18), P(mx[2], ym - 18), P(mx[3], ym)], 'force', 1.3), line([P(mx[0], ym), P(mx[3], ym)], 'ink', 0.8), txt(mx[3] + 8, ym - 2, 'M = const. on the specimen', 'start', 'note'));
  if (q.finite && f.crack > 0 && gap === 0) g.push(lead(P(xc, cy - rMin + 2), P(xc + 70, 18), 'Fatigue crack', 'start'));
  g.push(lead(P(xc - 40, cy - rAt(xc - 40)), P(xc - 94, 18), 'Hourglass specimen (R.R. Moore)', 'end'));
  // ── panels
  const y = 206;
  const h = 186;
  const cyc = f.deg / 360;
  const t0 = Math.max(0, cyc - 2.5);
  const ts = linspace(t0, Math.max(cyc, 0.001), 80);
  const sAt = (t: number) => -q.Sq * Math.cos(TAU * t);
  const p1 = plot(12, y, 236, h, 'Stress at the marked line', { x: [t0, t0 + 2.6], y: [-q.Sq * 1.35, q.Sq * 1.35], xl: 'revolutions', yl: 'MPa', yt: [[-q.Sq, fmt(-q.Sq, 3)], [0, '0'], [q.Sq, fmt(q.Sq, 3)]], xt: [] }, (to) => [
    line([to(t0, 0), to(t0 + 2.6, 0)], 'ink', 0.7),
    line(ts.map((t) => to(t, sAt(t))), ENG, 1.8),
    ...(gap === 0 ? [dot(to(cyc, sAt(cyc)))] : []),
    txt(to(t0 + 2.6, 0).x, to(0, q.Sq).y - 4, 'tension', 'end', 'note'),
    txt(to(t0 + 2.6, 0).x, to(0, -q.Sq).y + 12, 'compression', 'end', 'note'),
  ]);
  const xr0 = q.x0;
  const xr1 = Math.max(Math.log10(q.N2), xNf) + 1;
  const sn = (x: number) => Math.max(q.Se, q.S1 + ((q.S2 - q.S1) * (x - Math.log10(q.N1))) / (Math.log10(q.N2) - Math.log10(q.N1)));
  const xsn = linspace(xr0, xr1, 60);
  const sTop = Math.max(q.S1, q.Sq, sn(xr0)) * 1.12;
  const sBot = Math.min(q.Se, q.Sq) * 0.82;
  const dec = Array.from({ length: Math.floor(xr1) - Math.ceil(xr0) + 1 }, (_, i) => Math.ceil(xr0) + i);
  const p2 = plot(256, y, 290, h, 'S–N diagram', { x: [xr0, xr1], y: [sBot, sTop], xl: 'cycles N', yl: 'MPa', xt: dec.map((d): [number, string] => [d, pow10(d)]), val: `σ_a = ${stress(q.Sq)}` }, (to) => [
    line(xsn.map((x) => to(x, sn(x))), 'ink', 1.6),
    line([to(xr0, q.Se), to(xr1, q.Se)], 'ink', 0.9, { dash: '5 3' }),
    txt(to(xr1, 0).x, to(0, q.Se).y + 12, `σ_e = ${fmt(q.Se, 3)}`, 'end', 'note'),
    circ(to(Math.log10(q.N1), q.S1), 3, 'bg', { stroke: 'ink', w: 1.3 }),
    circ(to(Math.log10(q.N2), q.S2), 3, 'bg', { stroke: 'ink', w: 1.3 }),
    ...trace(to, [[xr0, q.Sq], [q.finite ? xNf : xr1, q.Sq]], (f.logN - xr0) / ((q.finite ? xNf : xr1) - xr0), TRUE),
    ...(q.finite && f.broken ? cross(to(xNf, q.Sq)) : [dot(to(f.logN, q.Sq))]),
    ...(q.finite && f.broken ? [txt(to(xNf, 0).x - 6, to(0, q.Sq).y + 16, `N_f = ${cycles(q.Nf)}`, 'end', 'title')] : []),
    ...(!q.finite && progress > 0.98 ? [txt(to(xr1, 0).x - 4, to(0, q.Sq).y - 8, 'run-out, no failure', 'end', 'title')] : []),
  ]);
  // fracture surface: beach marks from the origin, then the final overload zone
  const c = P(651, y + 100);
  const R = 50;
  const surf: Shape[] = [circ(c, R, metal, { stroke: 'edge', w: 1.2 })];
  if (f.crack > 0) {
    const org = P(c.x, c.y + R);
    const depth = f.crack * 2 * R;
    const region = (dd: number) => clipTo(arcPts(c.x, c.y, R, 0, TAU, 60), [circ(org, Math.max(0.1, dd * 1.25), 'shade', { op: 0.55 })]);
    surf.push(region(depth));
    for (let i = 1; i <= 7; i++) {
      const dd = (depth * i) / 7;
      surf.push(clipTo(arcPts(c.x, c.y, R, 0, TAU, 60), [circ(org, dd * 1.25, undefined, { stroke: 'edge', w: 0.7, op: 0.6 })]));
    }
    surf.push(circ(org, 2.5, 'force'), txt(c.x, y + h - 8, gap > 0 ? 'beach marks + overload zone' : 'beach marks from the origin', 'middle', 'note'));
    if (gap > 0) surf.push(clipTo(arcPts(c.x, c.y, R, 0, TAU, 60), [circ(c, R, { g: 'rad', c: P(c.x, c.y - R * 0.4), r: R * 0.9, stops: [[0, '#000', 0.25], [1, '#000', 0]] })]));
  } else surf.push(txt(c.x, c.y + 4, q.finite ? 'no crack yet' : 'no crack', 'middle', 'muted'));
  surf.push(axis(P(c.x - R - 8, c.y), P(c.x + R + 8, c.y)), axis(P(c.x, c.y - R - 8), P(c.x, c.y + R + 8)));
  return {
    H: 402,
    shapes: [...g, ...p1, ...p2, ...inset(554, y, 194, h, 'Fracture surface (qualitative)', surf)],
    view: 'Rotating-beam fatigue test, external view',
    scale: 'Schematic, specimen enlarged',
    phase: f.broken ? 'fatigue fracture' : f.crack > 0 ? 'crack growth' : 'cycling',
    stages: q.finite ? [['Crack initiation', 0.45], ['Crack growth', FATIGUE_END], ['Fracture', 1]] : [['Cycling below the endurance limit', 1]],
    hud: [
      ['Cycles N', `${cycles(f.broken ? q.Nf : f.N)}${q.finite ? ` of N_f = ${cycles(q.Nf)}` : ''}`],
      ['Stress amplitude', `±${stress(q.Sq)} (reversed, R = −1)`],
      ['Endurance limit', `σ_e = ${stress(q.Se)}${q.finite ? ', exceeded' : ', not exceeded'}`],
      ['State', f.broken ? 'fractured' : f.crack > 0 ? `crack depth ≈ ${fmt(f.crack * 100, 2)} % of d (qualitative)` : 'no visible crack'],
    ],
  };
}

// ───────────────────────────── creep ─────────────────────────────

export interface CreepData extends CreepParams {
  T: number;
  sigma: number;
  homol: number;
  t3: number;
}

export const creepScale = (c: CreepParams) => strainScale(neckState(creepFrame(c, 0.99)).eps);

export function creepDrawing(q: CreepData, progress: number, o: TestDrawOpts, hot: boolean): TestDrawing {
  const f = creepFrame(q, progress);
  const S = 0.44; // the longest specimen ends at 132 px, the weight below it stays in the picture
  const cx = 150;
  const yG = 128; // upper gage mark, fixed
  const map = (x: number, r: number) => P(cx + r * S, yG + (x - f.xL) * S);
  const rEnd = f.profile[0].y * S;
  const r0 = f.r0 * S;
  const rg = r0 * 1.6;
  const yGb = yG + (f.xR - f.xL) * S;
  const gap = f.broken ? 12 : 0; // the lower half falls together with its coupling and the weight
  const right = f.profile.map((q2) => map(q2.x, q2.y));
  const fil = (y0: number, s: 1 | -1) => Array.from({ length: 7 }, (_, i) => {
    const a = (i / 6) * (Math.PI / 2);
    return P(cx + rEnd + (rg - rEnd) * (1 - Math.cos(a)), y0 + s * 14 * Math.sin(a));
  });
  const half = [P(cx + rg, yG - 38), ...fil(yG, -1).reverse(), ...right, ...fil(yGb, 1), P(cx + rg, yGb + 38)];
  const full = [...half, ...half.map((p) => P(2 * cx - p.x, p.y)).reverse()];
  const ys = right.map((p) => p.y);
  const yN = (yG + yGb) / 2;
  const fill: Fill = o.strain
    ? { g: 'lin', a: P(0, yG), b: P(0, yGb), stops: right.filter((_, i) => i % 8 === 0).map((p, i): [number, string] => [i / 10, strainColor(2 * Math.log(r0 / (p.x - cx)), o.eMax)]) }
    : hot ? 'hotv' : o.work;
  const g: Shape[] = [];
  // frame, furnace, load train
  g.push(box(20, 14, 308, 22, 'die', { stroke: 'edge', w: 1.1 }), box(20, 36, 14, 400, 'steel', { cyl: 'y', stroke: 'edge' }), box(314, 36, 14, 400, 'steel', { cyl: 'y', stroke: 'edge' }));
  g.push(box(cx - 6, 36, 12, yG - 52 - 36, 'steel', { cyl: 'y', stroke: 'edge' }), box(cx - rg - 9, yG - 52, 2 * rg + 18, 24, 'die2', { stroke: 'edge', w: 1.1 }));
  const specimen = (clip?: Pt[]): Shape[] => {
    const s: Shape[] = [poly(full, fill, { stroke: 'edge', w: 1.1, ...(o.strain ? {} : { cyl: 'y' as const }) })];
    for (const u of linspace(0, 1, 9).slice(1, 8)) {
      const i = Math.round(u * 80);
      s.push(line([P(2 * cx - right[i].x + 0.6, ys[i]), P(right[i].x - 0.6, ys[i])], 'edge', 0.7, { op: 0.5 }));
    }
    return clip ? [clipTo(clip, s)] : s;
  };
  if (gap > 0) {
    g.push(...specimen([P(0, 0), P(330, 0), P(330, yN - 0.8), P(cx + 30, yN + 1.4), P(cx, yN - 1.2), P(cx - 30, yN + 1.4), P(0, yN - 0.8)]));
    g.push({ k: 'group', tf: `translate(0 ${gap})`, shapes: specimen([P(0, 400), P(330, 400), P(330, yN - 0.8), P(cx + 30, yN + 1.4), P(cx, yN - 1.2), P(cx - 30, yN + 1.4), P(0, yN - 0.8)]) });
  } else g.push(...specimen());
  const yW = yGb + 94; // the weight sinks with the lower gage mark
  const low: Shape[] = [box(cx - rg - 9, yGb + 28, 2 * rg + 18, 24, 'die2', { stroke: 'edge', w: 1.1 }), box(cx - 6, yGb + 52, 12, yW - yGb - 52, 'steel', { cyl: 'y', stroke: 'edge' })];
  low.push(...[36, 32, 36].map((hw, i) => box(cx - hw, yW + 12 * i, 2 * hw, 12, 'frame', { stroke: 'edge' })));
  g.push({ k: 'group', tf: `translate(0 ${gap})`, shapes: low });
  // furnace in section around the gage section
  const fy0 = 72;
  const fy1 = 316;
  for (const s of [-1, 1]) {
    const x0 = s < 0 ? cx - 92 : cx + 58;
    g.push(box(x0, fy0, 34, fy1 - fy0, 'refractory', { stroke: 'edge', w: 1.1 }));
    for (let yy = fy0 + 14; yy < fy1 - 8; yy += 16) g.push(circ(P(s < 0 ? x0 + 30 : x0 + 4, yy), 3, 'heat', { stroke: 'edge', w: 0.6 }));
  }
  g.push(box(cx - 92, fy0 - 10, 184, 10, 'refractory', { stroke: 'edge', w: 1 }), box(cx - 92, fy1, 184, 10, 'refractory', { stroke: 'edge', w: 1 }));
  // thermocouple on the gage section and extensometer rods from the gage marks
  g.push(line([P(cx + 108, yN - 20), P(cx + rEnd + 2, yN - 20)], 'copper', 1.6), circ(P(cx + rEnd + 2, yN - 20), 2.2, 'copper'));
  for (const [yy, xr, yEnd] of [[yG, cx - 52, fy1 + 40], [yGb + gap, cx - 44, fy1 + 26]]) g.push(line([P(cx - rEnd, yy), P(xr, yy), P(xr, yEnd)], 'edge', 1.6));
  g.push(box(cx - 60, fy1 + 26, 24, 30, 'frame', { stroke: 'edge' }), axis(P(cx, 40), P(cx, 416)));
  g.push(lead(P(cx + 104, yN - 20), P(222, 54), 'Thermocouple', 'start'), lead(P(cx - 75, fy0 + 26), P(44, 54), 'Split furnace', 'start'), lead(P(cx - 56, fy1 + 46), P(38, fy1 + 98), 'Extensometer', 'start'), txt(cx + 60, yW + 14 + gap, 'Dead weight', 'start', 'note'), txt(cx + 60, yW + 28 + gap, `W = σA₀ = ${force(q.sigma * 78.54)}`, 'start'));
  if (!f.broken) g.push(vec(P(cx + 48, yW), P(cx + 48, yW + 36), 'force', undefined, 2.2));
  g.push(dim(P(cx + rEnd, yG), P(cx + rEnd, yGb), r0 - rEnd + 16, 'l'));
  // ── curves
  const ts = linspace(0, q.tr, 120);
  const eR = creepStrain(q, q.tr);
  const t2 = Math.min(3 * q.tau, 0.7 * q.tr);
  const p1 = plot(342, 12, 406, 248, 'Creep curve at constant load and temperature', { x: [0, q.tr * 1.04], y: [0, eR * 1.15], xl: 'time t (h)', yl: 'strain ε', val: `ε = ${fmt(f.strain, 3)}` }, (to) => {
    const sh = (a: number, b: number, name: string, op: number): Shape[] => [box(to(a, 0).x, to(0, eR * 1.15).y, to(b, 0).x - to(a, 0).x, to(0, 0).y - to(0, eR * 1.15).y, 'muted', { op }), txt((to(a, 0).x + to(b, 0).x) / 2, to(0, eR * 1.15).y + 13, name, 'middle', 'title')];
    const ta = t2 * 0.6;
    const tb = q.t3 * 0.95;
    return [
      ...sh(0, t2, 'I', 0.1),
      ...sh(t2, q.t3, 'II', 0.04),
      ...sh(q.t3, q.tr, 'III', 0.1),
      line([to(ta, creepStrain(q, tb) - q.rate * (tb - ta)), to(tb, creepStrain(q, tb))], 'ink', 1, { dash: '5 3' }),
      txt(to((ta + tb) / 2, 0).x, to(0, creepStrain(q, (ta + tb) / 2) - q.rate * 0).y + 20, `slope ε̇_s = ${fmt(q.rate, 3)} h⁻¹`, 'start'),
      ...trace(to, ts.map((t) => [t, creepStrain(q, t)]), progress, TRUE),
      ...(f.broken ? cross(to(q.tr, eR)) : [dot(to(f.t, f.strain))]),
      ...(f.broken ? [txt(to(q.tr, 0).x - 8, to(0, eR).y + 4, `rupture, ε_r = ${fmt(eR, 3)}`, 'end', 'title')] : []),
    ];
  });
  const rMax = creepRate(q, q.tr);
  const rMin = Math.min(...ts.map((t) => creepRate(q, t)));
  const lo = Math.log10(rMin) - 0.25;
  const hi = Math.log10(Math.max(rMax, creepRate(q, 0))) + 0.2;
  const p2 = plot(342, 268, 406, 146, 'Creep rate (log scale)', { x: [0, q.tr * 1.04], y: [lo, hi], xl: 't (h)', yl: 'ε̇ (h⁻¹)', yt: logTicks(lo, hi) }, (to) => [
    line([to(0, Math.log10(q.rate)), to(q.tr * 1.04, Math.log10(q.rate))], 'ink', 0.9, { dash: '5 3' }),
    txt(to(q.tr * 0.5, 0).x, to(0, Math.log10(q.rate)).y + 13, 'steady-state minimum', 'middle', 'note'),
    ...trace(to, ts.map((t) => [t, Math.log10(creepRate(q, t))]), progress, ENG),
    ...(f.broken ? [] : [dot(to(f.t, Math.log10(f.rate)))]),
  ]);
  const stage = f.t < t2 ? 'I, primary (rate falls)' : f.t < q.t3 ? 'II, steady state' : f.broken ? 'rupture' : 'III, tertiary (neck, voids)';
  return {
    H: 426,
    shapes: [...g, ...p1, ...p2],
    view: `Creep test at ${fmt(q.T, 4)} °C, external view in the furnace (section)`,
    scale: f.notToScale ? 'Specimen 10 × 50 mm, elongation shortened' : 'Specimen 10 × 50 mm to scale',
    phase: stage,
    stages: [['I', t2 / q.tr], ['II steady state', q.t3 / q.tr], ['III', 0.992], ['Rupture', 1]],
    hud: [
      ['Time', `${fmt(f.t, 3)} of t_r = ${fmt(q.tr, 4)} h`],
      ['Creep strain ε', `${fmt(f.strain, 3)}, l = ${fmt(f.l, 4)} mm`],
      ['Creep rate', `${fmt(f.rate, 3)} h⁻¹`],
      ['Stage', `${stage}, T/T_m = ${fmt(q.homol, 2)}`],
    ],
  };
}
