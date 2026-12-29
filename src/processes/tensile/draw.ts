/**
 * Technical drawings of the tension, compression, strain-rate and torsion tests. Geometry and motion come from scene.ts
 * (tested), loads and strengths from the solved test. Pure, no React.
 */
import { strainColor, strainScale } from '../../core/colormap';
import { fmt } from '../../core/format';
import { arcPts, type Pt } from '../../core/geometry2d';
import { clamp, lerp, linspace } from '../../core/numeric';
import { rect, type Fill, type Shape } from '../../core/shapes';
import { P, TAU, axis, box, circ, clipTo, dim, inset, labelWidth, lead, line, poly, scaleBar, txt, vec } from '../../core/tech';
import { ENG, TRUE, cross, dot, eCol, force, logTicks, plot, stress, trace, turned, type TestDrawOpts, type TestDrawing } from './plot';
import { barOutline, barrelRadius, compressionFrame, compressionPlanes, neckState, neckStress, readingFrame, scribedRings, tensionFrame, torsionFrame, type TensionFrame } from './scene';

const ring = { op: 0.65 };

// ───────────────────────────── tension rig ─────────────────────────────

const CY = 98;
const XG = 128; // fixed left gage mark

interface RigOpts {
  /** Load now (N). */
  load: number;
  fractured: boolean;
  /** Text at the load arrow instead of the value. */
  text?: string;
}

/** Round specimen (ASTM E8 type) in wedge grips with extensometer and load cell; external view, fixed grip on the left. */
function tensionRig(f: TensionFrame, o: TestDrawOpts, r: RigOpts): Shape[] {
  const { dx, xR, xN, rEnd, rg, filletL, filletR, top, rAt, rN, lip } = barOutline(f, XG);
  const half = [P(XG - 82, rg), ...filletL, ...top, ...filletR, P(xR + 82, rg)];
  const up = (pts: Pt[]) => pts.map((q) => P(q.x, CY - q.y));
  const dn = (pts: Pt[]) => pts.map((q) => P(q.x, CY + q.y));
  const closed = (pts: Pt[]) => [...up(pts), ...dn(pts).reverse()];
  // local strain from the local area
  const xa = XG - 82;
  const xb = xR + 82;
  const sOf = (x: number) => (x - xa) / (xb - xa);
  const stops: [number, string][] = [[0, strainColor(0, o.eMax)], [sOf(XG - 24), strainColor(0, o.eMax)], ...top.filter((_, i) => i % 4 === 0).map((q): [number, string] => [sOf(q.x), strainColor(2 * Math.log(f.r0 / q.y), o.eMax)]), [sOf(xR + 24), strainColor(0, o.eMax)], [1, strainColor(0, o.eMax)]];
  const fill: Fill = o.strain ? { g: 'lin', a: P(xa, 0), b: P(xb, 0), stops } : o.work;
  const body = (pts: Pt[]): Shape => poly(pts, fill, { stroke: 'edge', w: 1.1, ...(o.strain ? {} : { cyl: 'x' as const }) });
  const rings = scribedRings(f.profile, 10).map((x) => x + dx);
  const ringLines = (keep: (x: number) => boolean): Shape[] => rings.filter(keep).map((x) => line([P(x, CY - rAt(x) + 0.6), P(x, CY + rAt(x) - 0.6)], 'edge', 0.8, ring));
  const gageMark = (x: number): Shape => line([P(x, CY - rEnd), P(x, CY + rEnd)], 'edge', 1.3);
  const grip = (face: number, d: 1 | -1): Shape[] => {
    const q = (x: number, y: number) => P(face + d * x, CY + y);
    return [
      poly([q(0, -rg - 28), q(74, -rg - 28), q(74, rg + 28), q(0, rg + 28), q(0, rg + 18), q(56, rg + 8), q(56, -rg - 8), q(0, -rg - 18)], 'die', { stroke: 'edge', w: 1.1 }),
      ...[-1, 1].flatMap((s) => [
        poly([q(2, s * rg), q(54, s * rg), q(54, s * (rg + 8.4)), q(2, s * (rg + 17.6))], s < 0 ? 'tool' : 'tool2', { stroke: 'edge', w: 1 }),
        line(Array.from({ length: 27 }, (_, i) => q(2 + i * 2, s * (rg + (i % 2 ? 1.8 : 0)))), 'edge', 0.8),
      ]),
    ];
  };
  const g = f.gap;
  const out: Shape[] = [box(0, CY - rg - 34, 14, 2 * rg + 68, 'die2', { stroke: 'edge', w: 1.1 }), box(14, CY - 13, 12, 26, 'steel', { cyl: 'x', stroke: 'edge' })];
  if (g > 0) {
    // ductile fracture: flat fibrous centre, 45° shear lips: the left half keeps the cup, the right half the cone
    const xLip = xN + lip;
    const left = [...half.filter((q) => q.x < xLip), P(xLip, rAt(xLip))];
    const right = [P(xN, rN - lip), P(xLip, rAt(xLip)), ...half.filter((q) => q.x > xLip)].map((q) => P(q.x + g, q.y));
    out.push(body(closed(left)), line([P(xLip, CY - rN + 1), P(xN, CY - rN + lip), P(xN, CY + rN - lip), P(xLip, CY + rN - 1)], 'edge', 0.9, { dash: '3 2.4' }));
    out.push(poly(closed(right), fill, { stroke: 'edge', w: 1.1, ...(o.strain ? {} : { cyl: 'x' as const }) }), line([P(xLip + g, CY - rAt(xLip)), P(xLip + g, CY + rAt(xLip))], 'edge', 0.8, ring));
    out.push(...ringLines((x) => x < xN - 2), { k: 'group', tf: `translate(${g} 0)`, shapes: ringLines((x) => x > xLip + 2) });
  } else out.push(body(closed(half)), ...ringLines(() => true));
  out.push(gageMark(XG), gageMark(xR + g));
  out.push(...grip(XG - 30, -1), ...grip(xR + g + 30, 1));
  out.push(axis(P(4, CY), P(xR + g + 170, CY)));
  // load train
  const xc = xR + g + 104;
  out.push(box(xc, CY - 9, 12, 18, 'steel', { cyl: 'x', stroke: 'edge' }), box(xc + 12, CY - 20, 38, 40, 'frame', { stroke: 'edge', w: 1.1 }), txt(xc + 31, CY + 33, 'Load cell', 'middle', 'note'));
  if (!r.fractured) out.push(vec(P(xc + 54, CY), P(xc + 94, CY), 'force', undefined, 2.4), txt(xc + 54, CY - 12, r.text ?? `P = ${force(r.load)}`, 'start', 'title'));
  else out.push(txt(xc + 56, CY + 4, 'P = 0', 'start', 'title'));
  // clip-on extensometer on the gage marks
  const ye = CY - Math.max(f.r0, 16) - 36;
  const len0 = (XG + (f.xR - f.xL) / (1 + f.e) - XG) * 0.46;
  out.push(
    box(XG + 8, ye + 4, xR + g - XG - 8, 4, 'steel', { stroke: 'edge', w: 0.8 }),
    box(XG - 4, ye, len0, 12, 'frame', { stroke: 'edge', w: 1 }),
    poly([P(XG - 4, ye + 12), P(XG + 4, ye + 12), P(XG + 1.6, CY - rEnd - 4), P(XG, CY - rEnd), P(XG - 1.6, CY - rEnd - 4)], 'steel', { stroke: 'edge', w: 0.8 }),
    poly([P(xR + g - 4, ye + 1), P(xR + g + 4, ye + 1), P(xR + g + 1.6, CY - rEnd - 4), P(xR + g, CY - rEnd), P(xR + g - 1.6, CY - rEnd - 4)], 'steel', { stroke: 'edge', w: 0.8 }),
  );
  return out;
}

/** Magnified axial section of the smallest section with the axial stress over the radius. */
function neckPanel(x: number, y: number, w: number, h: number, f: TensionFrame, d0: number, eF: number, n: number, sFlow: number, o: TestDrawOpts): Shape[] {
  const c = y + 24 + (h - 34) / 2;
  const r0 = Math.min((h - 62) / 2, 60);
  const k = r0 / f.r0;
  const xs = x + w * 0.31;
  const st = neckState(f);
  const a = st.a * k;
  const R = st.R * k;
  const prof = f.profile.map((q) => P(xs + (q.x - f.xNeck) * k, q.y * k));
  const right = x + (f.gap > 0 ? w * 0.5 : Math.min(w * 0.62, w - 100));
  const fillOf = (): Fill => (o.strain ? { g: 'lin', a: prof[0], b: P(prof[80].x, prof[0].y), stops: prof.filter((_, i) => i % 4 === 0).map((q, i): [number, string] => [i / 20, strainColor(2 * Math.log(r0 / q.y), o.eMax)]) } : o.work === 'hot' ? '#d9773a' : o.work);
  const win = rect(x + 1, y + 18, right - x, h - 20);
  const rAt = (q: number) => {
    const i = clamp(((q - prof[0].x) / (prof[80].x - prof[0].x)) * 80, 0, 79.999);
    const j = Math.floor(i);
    return lerp(prof[j].y, prof[j + 1].y, i - j);
  };
  const sec = (pts: Pt[]): Shape[] => [poly([...pts.map((q) => P(q.x, c - q.y)), ...pts.map((q) => P(q.x, c + q.y)).reverse()], fillOf(), { stroke: 'edge', w: 1.1 })];
  const out: Shape[] = [];
  const dam = clamp((st.eps - n) / Math.max(1e-6, eF - n), 0, 1);
  const body: Shape[] = [];
  if (f.gap > 0) {
    const g = f.gap * 1.3;
    const lip = a * 0.36;
    const rc = a - lip;
    const jag = Array.from({ length: 13 }, (_, i) => P(xs + (i % 2 ? 1.8 : -1.2), c - rc + (2 * rc * i) / 12));
    const face = [P(xs + lip, c - rAt(xs + lip)), P(xs, c - rc), ...jag.slice(1, 12), P(xs, c + rc), P(xs + lip, c + rAt(xs + lip))];
    const L = prof.filter((q) => q.x < xs + lip - 0.5);
    const Rr = prof.filter((q) => q.x > xs + lip + 0.5);
    body.push(
      poly([...L.map((q) => P(q.x, c - q.y)), ...face, ...L.map((q) => P(q.x, c + q.y)).reverse()], fillOf(), { stroke: 'edge', w: 1.1 }),
      { k: 'group', tf: `translate(${g} 0)`, shapes: [poly([...face.slice().reverse(), ...Rr.map((q) => P(q.x, c - q.y)), ...Rr.map((q) => P(q.x, c + q.y)).reverse()], fillOf(), { stroke: 'edge', w: 1.1 })] },
    );
    out.push(clipTo(win, body), lead(P(xs + lip * 0.5, c - rc - lip * 0.5), P(right + 10, c - 30), 'Shear lip, 45°', 'start'), lead(P(xs + g * 0.5, c + rc * 0.3), P(right + 10, c + 30), 'Fibrous centre', 'start'));
  } else {
    body.push(...sec(prof));
    // microvoids open in the triaxially stressed centre and join to a crack before the bar separates
    if (dam > 0.45) {
      const u = (dam - 0.45) / 0.55;
      for (let i = -4; i <= 4; i++) if (Math.abs(i) <= 1 + u * 3.2) body.push(poly(arcPts(0, 0, 1, 0, TAU, 12).map((q) => P(xs + (i % 2 ? 1.5 : -1.2) + q.x * (1 + 1.6 * u), c + (i / 5) * a * 0.62 + q.y * (0.8 + u * a * 0.075))), 'edge'));
    }
    const ys = linspace(-1, 1, 25);
    const base = ys.map((s) => P(xs, c + s * a));
    const vals = ys.map((s) => (sFlow > 0 ? neckStress(a, R, Math.abs(s) * a) : 0));
    const len = Math.min(w * 0.2, 62);
    const tip = base.map((q, i) => P(q.x + vals[i] * len, q.y));
    if (sFlow > 0) {
      body.push(poly([...base, ...[...tip].reverse()], 'force', { op: 0.14 }), line(tip, 'force', 1.5), line([base[0], base[24]], 'force', 1));
      for (let i = 2; i < 25; i += 4) body.push(vec(base[i], tip[i], 'force', undefined, 1));
    }
    out.push(clipTo(win, body));
    out.push(dim(P(xs - 16, c - rAt(xs - 16)), P(xs - 16, c + rAt(xs - 16)), -0.1, 'd'));
    const xt = x + w - 8;
    out.push(
      txt(xt, c - 52, `d = ${fmt((st.a * d0) / f.r0, 3)} mm`, 'end', 'title'),
      txt(xt, c - 30, `ε = ${fmt(st.eps, 3)}`, 'end', 'title'),
      txt(xt, c - 16, 'from ln(A₀/A)', 'end', 'note'),
      txt(xt, c + 6, f.delta > 0.01 ? `σ centre ${fmt(vals[12], 3)}×` : 'σ uniform', 'end', 'title'),
      txt(xt, c + 20, f.delta > 0.01 ? 'the surface value' : 'no neck', 'end', 'note'),
      ...(f.delta > 0.01 && w > 300 ? [txt(xt, c + 34, `neck a/R = ${fmt(a / R, 2)}`, 'end', 'note')] : []),
    );
  }
  out.push(axis(P(x + 4, c), P(right + (w > 300 ? 12 : 1), c)));
  return inset(x, y, w, h, w > 300 ? 'Smallest section, magnified, axial stress σ over the radius' : 'Smallest section, axial stress σ', out);
}

const uniformEnd = (f: (p: number) => TensionFrame): number => {
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 22; i++) {
    const m = (lo + hi) / 2;
    if (f(m).necking) hi = m;
    else lo = m;
  }
  return hi;
};

export interface TensionData {
  l0: number;
  d0: number;
  lf: number;
  df: number;
  /** True uniform strain (Considère). */
  eu: number;
  /** Flow curve σ(ε) of this bar (MPa). */
  flow: (eps: number) => number;
  Y: number;
}

export const tensionScale = (d: Pick<TensionData, 'd0' | 'df'>) => strainScale(2 * Math.log(d.d0 / d.df));

/** Complete tension test: uniform elongation, neck and fracture, with both stress–strain curves. */
export function tensionDrawing(d: TensionData, progress: number, o: TestDrawOpts, title: string): TestDrawing {
  const at = (p: number) => tensionFrame(d.l0, d.d0, d.lf, d.df, d.eu, p, true);
  const f = at(progress);
  const st = neckState(f);
  const A0 = (Math.PI * d.d0 ** 2) / 4;
  const engOf = (eps: number) => d.flow(eps) * Math.exp(-eps); // load on the smallest section / A0
  const broken = f.phase === 'fracture';
  const P0 = broken ? 0 : engOf(st.eps) * A0;
  const samples = linspace(0, 0.92, 93).map((p) => {
    const q = at(Math.min(p, 0.9199));
    const s = neckState(q);
    return { e: q.e, eps: s.eps, s: d.flow(s.eps), S: engOf(s.eps) };
  });
  const last = samples[samples.length - 1];
  const eps: [number, number][] = samples.map((q) => [q.eps, q.s]);
  const eng: [number, number][] = samples.map((q) => [q.e, q.S]);
  const i = samples.reduce((m, q, j) => (q.S > samples[m].S ? j : m), 0);
  const u = clamp(progress / 0.92, 0, 1);
  const xMax = Math.max(last.eps, last.e) * 1.08;
  const yMax = Math.max(...samples.map((q) => q.s)) * 1.16;
  const uts = samples[i];
  const live = samples[Math.min(92, Math.round(u * 92))];
  const curve = plot(12, 202, 388, 190, 'Stress–strain curves', { x: [0, xMax], y: [0, yMax], xl: 'strain e, ε', yl: 'MPa' }, (to) => {
    const U = to(uts.e, uts.S);
    const right = to(xMax, uts.S);
    const tEnd = to(last.eps, last.s);
    const eEnd = to(last.e, last.S);
    return [
      line([to(0, uts.S), right], 'ink', 0.8, { dash: '4 3', op: 0.6 }),
      ...trace(to, eps, u, TRUE),
      ...trace(to, eng, u, ENG),
      circ(U, 2.6, 'bg', { stroke: 'ink' }),
      txt(right.x, right.y + (eEnd.x > right.x - 110 ? -5 : 12), `UTS = ${stress(uts.S)}`, 'end'),
      txt(tEnd.x - 8, tEnd.y - 9, 'true σ–ε', 'end', 'title'),
      txt(Math.min(eEnd.x + 4, right.x - 100), Math.max(eEnd.y, U.y) + 20, 'engineering S–e', 'start', 'title'),
      ...(u >= 1 ? [...cross(tEnd), ...cross(eEnd)] : [dot(to(live.eps, live.s)), dot(to(live.e, live.S))]),
    ];
  });
  const pN = uniformEnd(at);
  const s: TestDrawing = {
    load: P0,
    H: 402,
    shapes: [
      ...tensionRig(f, o, { load: P0, fractured: broken }),
      dim(P(XG, CY + f.profile[0].y), P(f.xR + XG - f.xL + f.gap, CY + f.profile[0].y), -(f.r0 - f.profile[0].y + 22), broken ? `pieces fitted together: l_f = ${fmt(d.lf, 4)} mm` : `gage length l = ${fmt(f.l, 4)} mm`),
      txt(XG + 70 * 0, CY - Math.max(f.r0, 16) - 42, `Extensometer, Δl = ${fmt(f.l - d.l0, 3)} mm`, 'start', 'note'),
      ...curve,
      ...neckPanel(410, 202, 338, 190, f, d.d0, last.eps, d.eu, st.eps > 0 ? d.flow(st.eps) : 0, o),
    ],
    view: title,
    scale: f.schematic ? 'Neck length limited by the gage length' : 'Gage section to scale',
    phase: broken ? 'cup-and-cone fracture' : f.necking ? 'necking' : 'uniform elongation',
    stages: pN < 0.9 ? [['Uniform elongation (ε < n)', pN], ['Necking', 0.92], ['Fracture', 1]] : [['Uniform elongation', 0.92], ['Fracture', 1]],
    hud: [
      ['Elongation e', `${fmt(f.e * 100, 3)} %`],
      ['True strain, smallest section', fmt(st.eps, 3)],
      ['Engineering / true stress', broken ? '0 (broken)' : `${fmt(engOf(st.eps), 3)} / ${stress(d.flow(st.eps))}`],
      ['Regime', broken ? 'Ductile cup-and-cone fracture' : f.necking ? 'Necking: load falls, only the neck thins' : 'Uniform: the whole gage section thins'],
    ],
  };
  return s;
}

// ───────────────────────────── evaluation of readings ─────────────────────────────

export interface Reading {
  e: number;
  s: number;
  name: string;
}

export interface FitData {
  l0: number;
  d0: number;
  K: number;
  n: number;
  pts: Reading[];
  R2?: number;
}

export const fitScale = (d: FitData) => strainScale(Math.max(...d.pts.map((q) => q.e)));

/** Uniform elongation with readings of load and length; K and n follow from the log–log line. */
export function fitDrawing(d: FitData, progress: number, o: TestDrawOpts): TestDrawing {
  const eEnd = Math.max(...d.pts.map((q) => q.e));
  const lEnd = d.l0 * Math.exp(eEnd);
  const f = tensionFrame(d.l0, d.d0, lEnd, d.d0 * Math.sqrt(d.l0 / lEnd), 99, progress, false);
  const A0 = (Math.PI * d.d0 ** 2) / 4;
  const sig = (e: number) => (e > 0 ? d.K * Math.pow(e, d.n) : 0);
  const load = sig(f.eps) * A0 * Math.exp(-f.eps);
  const seen = (q: Reading) => f.eps >= q.e - 1e-9;
  const all = d.pts.every(seen);
  const xMax = eEnd * 1.12;
  const yMax = Math.max(sig(eEnd), ...d.pts.map((q) => q.s)) * 1.18;
  const es = linspace(0, eEnd, 60);
  const a = plot(12, 202, 370, 190, 'True stress–strain readings', { x: [0, xMax], y: [0, yMax], xl: 'true strain ε', yl: 'MPa', val: `σ = ${stress(sig(f.eps))}` }, (to) => [
    ...trace(to, es.map((e) => [e, sig(e)]), f.eps / eEnd, TRUE),
    ...d.pts.filter(seen).flatMap((q, i) => [circ(to(q.e, q.s), 4, 'bg', { stroke: 'ink', w: 1.4 }), txt(to(q.e, q.s).x + (i === d.pts.length - 1 ? -2 : 8), to(q.e, q.s).y + 17, q.name, i === d.pts.length - 1 ? 'end' : 'start', 'title')]),
    dot(to(f.eps, sig(f.eps))),
  ]);
  const lx = d.pts.map((q) => Math.log(q.e));
  const ly = d.pts.map((q) => Math.log(q.s));
  const mx = Math.max(0.15, (Math.max(...lx) - Math.min(...lx)) * 0.22);
  const my = Math.max(0.04, (Math.max(...ly) - Math.min(...ly)) * 0.4);
  const x0 = Math.min(...lx) - mx;
  const x1 = Math.max(...lx) + mx;
  const fit = (x: number) => Math.log(d.K) + d.n * x;
  const yLo = Math.min(...ly, fit(x0)) - my * 0.5;
  const yHi = Math.max(...ly, fit(x1)) + my * 0.7;
  const b = plot(392, 202, 356, 190, d.pts.length > 2 ? 'Least-squares line ln σ = ln K + n ln ε' : 'Log–log line ln σ = ln K + n ln ε', { x: [x0, x1], y: [yLo, yHi], xl: 'ln ε', yl: 'ln σ', val: all ? `n = ${fmt(d.n, 3)}` : undefined }, (to) => {
    const g: Shape[] = [];
    if (all) {
      const xa = lerp(x0, x1, 0.34);
      const xb = lerp(x0, x1, 0.66);
      g.push(
        line([to(x0, fit(x0)), to(x1, fit(x1))], TRUE, 1.9),
        line([to(xa, fit(xa)), to(xb, fit(xa)), to(xb, fit(xb))], 'ink', 0.9, { dash: '4 3' }),
        txt(to(xb, 0).x + 6, (to(xb, fit(xa)).y + to(xb, fit(xb)).y) / 2 + 12, `slope n = ${fmt(d.n, 3)}`, 'start', 'title'),
        txt(to(x0, 0).x + 10, to(0, yHi).y + 14, `K = ${stress(d.K)}${d.R2 !== undefined ? `, R² = ${fmt(d.R2, 4)}` : ''}`, 'start', 'title'),
      );
      // residuals of the regression
      d.pts.forEach((_, i) => g.push(line([to(lx[i], ly[i]), to(lx[i], fit(lx[i]))], 'force', 1.4)));
    }
    d.pts.forEach((q, i) => seen(q) && g.push(circ(to(lx[i], ly[i]), 4, 'bg', { stroke: 'ink', w: 1.4 })));
    if (f.eps > 0 && Math.log(f.eps) > x0) g.push(dot(to(Math.log(f.eps), fit(Math.log(f.eps)))));
    return g;
  });
  const next = d.pts.find((q) => !seen(q));
  const stageEnds = d.pts.map((q): [string, number] => [`To ${q.name.split(':')[0].toLowerCase()}`, clamp((Math.exp(q.e) - 1) / (Math.exp(eEnd) - 1), 0, 1)]).sort((p, q) => p[1] - q[1]);
  return {
    load: load,
    H: 402,
    shapes: [
      ...tensionRig(f, o, { load, fractured: false }),
      dim(P(XG, CY + f.profile[0].y), P(f.xR + XG - f.xL, CY + f.profile[0].y), -(f.r0 - f.profile[0].y + 22), `gage length l = ${fmt(f.l, 4)} mm`),
      txt(XG, CY - Math.max(f.r0, 16) - 42, `Extensometer, Δl = ${fmt(f.l - d.l0, 3)} mm`, 'start', 'note'),
      ...a,
      ...b,
    ],
    view: 'Tension test in the uniform range, external view',
    scale: 'Gage section to scale',
    phase: next ? `loading to ${next.name}` : 'flow curve fitted',
    stages: stageEnds.map(([n, e]) => [e < 0.12 ? n.replace('To reading ', '') : n, e]),
    hud: [
      ['True strain ε = ln(l/l₀)', fmt(f.eps, 3)],
      ['Diameter (constant volume)', `${fmt((2 * f.profile[0].y) / f.k, 4)} mm`],
      ['True stress σ = P/A', stress(sig(f.eps))],
      ['Flow curve', all ? `σ = ${fmt(d.K, 4)} ε^${fmt(d.n, 3)} MPa` : `${d.pts.filter(seen).length} of ${d.pts.length} readings taken`],
    ],
  };
}

// ───────────────────────────── one reading ─────────────────────────────

export interface ReadingData {
  l0: number;
  d0: number;
  /** Length at the reading (mm); `lKnown` = measured, otherwise only the elastic part or an assumed length is drawn. */
  l: number;
  lKnown: boolean;
  lPerm: number;
  /** Engineering stress at the reading (MPa), 0 = the load is not known. */
  S: number;
  E: number; // GPa
  Y: number;
  UTS: number;
  /** Elastic strain given back on unloading. */
  eEl: number;
  /** Lengths of the incremental strain sum. */
  steps: number[];
}

/** Bar loaded to one reading and unloaded again, with the strain definitions and the elastic recovery. */
export function readingDrawing(d: ReadingData, progress: number, o: TestDrawOpts): TestDrawing {
  const { f, phase, up, down } = readingFrame(d, progress);
  const A0 = (Math.PI * d.d0 ** 2) / 4;
  const loaded = d.S > 0;
  const plastic = d.S > d.Y;
  const e1 = d.l / d.l0 - 1;
  const eY = Math.min(d.Y / (d.E * 1000), e1 * 0.5);
  // elastic line to the yield point, then a curve through the reading (shape schematic)
  const Sr = loaded ? d.S : 1;
  const S = (e: number) => (loaded && !plastic ? (Sr * e) / e1 : loaded ? (e <= eY ? (d.Y * e) / eY : d.Y + (Sr - d.Y) * Math.sqrt((e - eY) / (e1 - eY))) : Math.pow(clamp(e / e1, 0, 1), 0.2));
  const now = phase === 'unload' ? Sr * (1 - down) : S(e1 * up);
  const eNow = f.e;
  const xs = 12;
  const both = loaded && d.lKnown;
  const wA = both ? 236 : 362;
  const es = [...linspace(0, eY, 6), ...linspace(eY, e1, 50)];
  const panels: Shape[] = [];
  const load: [number, number][] = es.map((e) => [e, S(e)]);
  panels.push(
    ...plot(xs, 202, wA, 190, loaded ? 'Engineering stress S = P/A₀' : 'Load–extension path (shape only)', { x: [0, e1 * 1.14], y: [0, (loaded ? Math.max(Sr, d.Y) : 1) * 1.28], xl: d.lKnown ? 'e = Δl/l₀' : plastic ? 'e (not measured)' : 'e = S/E', yl: loaded ? 'MPa' : 'P', ...(d.lKnown || !plastic ? {} : { xt: [] }), ...(loaded ? {} : { yt: [] }) }, (to) => [
      ...(loaded ? [line([to(0, d.Y), to(e1 * 1.14, d.Y)], 'ink', 0.8, { dash: '4 3', op: 0.6 }), txt(to(e1 * 0.16, 0).x, to(0, d.Y).y + 12, `Y = ${stress(d.Y)}`, 'start', 'note')] : []),
      ...trace(to, load, phase === 'load' ? load.findIndex((q) => q[0] >= e1 * up - 1e-12) / (load.length - 1) : 1, ENG),
      ...(loaded && down > 0 ? [line([to(e1, Sr), to(eNow, now)], 'force', 2)] : []),
      ...(loaded ? [txt(to(e1, 0).x, to(0, Sr).y - 9, `S = ${stress(Sr)}`, 'end', 'title')] : []),
      dot(to(eNow, now)),
    ]),
  );
  let x = xs + wA + 10;
  if (loaded) {
    const w = both ? 236 : 748 - x;
    const eE = d.eEl;
    panels.push(
      ...plot(x, 202, w, 190, 'Unloading, strain axis magnified', { x: [-0.35, 1.45], y: [0, Sr * 1.28], xl: plastic ? 'permanent | elastic strain' : 'elastic strain', yl: 'MPa', xt: [[0, plastic ? 'eₚ' : '0'], [1, 'reading']] }, (to) => [
        line([to(0, 0), to(1, Sr)], 'ink', 1, { dash: '4 3', op: 0.6 }),
        ...(phase === 'load' ? [] : [line([to(1, Sr), to(1 - down, Sr * (1 - down))], 'force', 2.2), dot(to(1 - down, Sr * (1 - down)))]),
        ...(plastic ? [line([to(-0.35, Sr * 0.985), to(1, Sr)], ENG, 1.6)] : []),
        line([to(1, 0), to(1, Sr)], 'ink', 0.8, { dash: '2 3' }),
        dim(to(0, Sr * 0.17), to(1, Sr * 0.17), -0.1, `${fmt(eE * 1000, 3)}·10⁻³`),
        txt(to(-0.3, 0).x, to(0, Sr * 1.13).y, `slope E = ${fmt(d.E, 3)} GPa`, 'start', 'title'),
      ]),
    );
    x += w + 10;
  }
  if (d.lKnown) {
    const w = 748 - x;
    const L = d.steps;
    const sum = L.map((_, i) => L.slice(1, i + 1).reduce((a, l, j) => a + (l - L[j]) / L[j], 0));
    const eT = Math.log(d.l / d.l0);
    const top = e1 * 1.6;
    const lNow = phase === 'load' ? lerp(d.l0, d.l, up) : d.l;
    const n = L.length - 1;
    panels.push(
      ...plot(x, 202, w, 190, w > 280 ? 'Strains over the length: e = Δl/l₀, ε = ln(l/l₀)' : 'Engineering and true strain', { x: [d.l0, d.l + (d.l - d.l0) * 0.06], y: [0, top], xl: 'l (mm)', yl: 'strain' }, (to) => [
        ...L.slice(1).map((l, i) => poly([to(L[i], 0), to(L[i], sum[i + 1]), to(l, sum[i + 1]), to(l, 0)], TRUE, { op: lNow >= l - 1e-9 ? 0.25 : 0.08, stroke: 'edge', w: 0.6 })),
        ...trace(to, linspace(d.l0, d.l, 40).map((l) => [l, l / d.l0 - 1]), (lNow - d.l0) / (d.l - d.l0), ENG),
        ...trace(to, linspace(d.l0, d.l, 40).map((l) => [l, Math.log(l / d.l0)]), (lNow - d.l0) / (d.l - d.l0), TRUE),
        txt(to(d.l0, 0).x + 8, to(0, top).y + 12, `e = ${fmt(e1, 4)}`, 'start', 'title'),
        txt(to(d.l0, 0).x + 8, to(0, top).y + 27, `ε = ${fmt(eT, 4)}`, 'start', 'title'),
        txt(to(d.l0, 0).x + 8, to(0, top).y + 42, `Σ Δl/l = ${fmt(sum[n], 4)} (${n} steps)`, 'start'),
        dot(to(lNow, lNow / d.l0 - 1)),
        dot(to(lNow, Math.log(lNow / d.l0)), TRUE),
      ]),
    );
  }
  const P0 = now * A0;
  const measured = d.lKnown || !plastic;
  return {
    load: P0,
    H: 402,
    shapes: [
      ...tensionRig(f, o, { load: P0, fractured: loaded && phase === 'unload' && down >= 1, text: loaded ? undefined : 'P not given' }),
      dim(P(XG, CY + f.profile[0].y), P(f.xR + XG - f.xL, CY + f.profile[0].y), -(f.r0 - f.profile[0].y + 22), measured ? `gage length l = ${fmt(f.l, 5)} mm` : `l₀ = ${fmt(d.l0, 4)} mm, elongation not measured`),
      ...(measured ? [txt(XG, CY - Math.max(f.r0, 16) - 42, `Extensometer, Δl = ${fmt(f.l - d.l0, 3)} mm`, 'start', 'note')] : []),
      ...panels,
    ],
    view: 'Tension test, one reading, external view',
    scale: measured ? 'Gage section to scale' : 'Elongation schematic, not measured',
    phase: phase === 'unload' ? 'unloading, elastic recovery' : phase === 'hold' ? 'reading taken' : 'loading to the reading',
    stages: d.lPerm < d.l ? [['Loading', 0.62], ['Reading', 0.7], ['Unloading, elastic recovery', 1]] : [['Loading to the reading', 1]],
    hud: [
      ['Engineering stress S', loaded ? stress(now) : 'load not given'],
      ['Engineering strain e', measured ? fmt(eNow, 4) : 'length not given'],
      ['State at the reading', !loaded ? 'strains only' : d.S >= d.UTS ? 'above the UTS: it breaks' : plastic ? 'plastic, S > Y' : 'elastic, S ≤ Y'],
      ['Elastic recovery', loaded ? `${fmt(d.eEl * 1000, 3)}·10⁻³` : 'needs the load'],
    ],
  };
}

// ───────────────────────────── raw record ─────────────────────────────

export interface RawData {
  l0: number;
  d0: number;
  lf: number;
  df: number;
  lu: number;
  Pel: number; // N
  dlel: number;
  Py: number;
  Pmax: number;
  Pf: number;
  E: number; // GPa
  K: number;
  n: number;
}

export function rawDrawing(d: RawData, progress: number, o: TestDrawOpts): TestDrawing {
  const A0 = (Math.PI * d.d0 ** 2) / 4;
  const E = d.E * 1000;
  const Y = d.Py / A0;
  const UTS = d.Pmax / A0;
  const Sf = d.Pf / A0;
  const at = (p: number) => tensionFrame(d.l0, d.d0, d.lf, d.df, Math.log(d.lu / d.l0), p, true);
  const f = at(progress);
  const st = neckState(f);
  const eu = d.lu / d.l0 - 1;
  const ef = Math.max(d.lf / d.l0 - 1, eu + 1e-6);
  // engineering curve through the readings: elastic line, flow curve with the fitted K and n, then down to P_f
  const eng = (e: number) => (e <= eu ? Math.min(E * e, Math.max(Y, Math.min(UTS, d.K * Math.pow(Math.max(1e-9, Math.log(1 + e)), d.n) / (1 + e)))) : UTS - (UTS - Sf) * ((e - eu) / (ef - eu)) ** 2);
  const broken = f.phase === 'fracture';
  const load = broken ? 0 : eng(f.e) * A0;
  const u = clamp(progress / 0.92, 0, 1);
  const kN = (s: number) => (s * A0) / 1000;
  const es = linspace(0, ef, 120);
  const rec = plot(12, 202, 262, 190, 'Load–extension record', { x: [0, ef * d.l0 * 1.1], y: [0, kN(UTS) * 1.22], xl: 'Δl (mm)', yl: 'P (kN)' }, (to) => {
    const U = to(eu * d.l0, kN(UTS));
    const F = to(ef * d.l0, kN(Sf));
    const at0 = to(d.Py / A0 / E * d.l0 + 0.002 * d.l0, kN(Y));
    return [
      ...trace(to, es.map((e) => [e * d.l0, kN(eng(e))]), u, ENG),
      ...(f.e >= eu ? [circ(U, 3, 'bg', { stroke: 'ink', w: 1.3 })] : []),
      circ(at0, 3, 'bg', { stroke: 'ink', w: 1.3 }),
      txt(U.x, U.y - 8, `P_max ${fmt(d.Pmax / 1000, 3)} kN`, 'middle', 'title'),
      txt(at0.x + 8, at0.y + 14, `P_y ${fmt(d.Py / 1000, 3)} kN`, 'start'),
      txt(F.x - 6, F.y + 14, `P_f ${fmt(d.Pf / 1000, 3)} kN`, 'end'),
      ...(broken ? cross(F) : [dot(to(f.e * d.l0, kN(eng(f.e))))]),
    ];
  });
  // knee drawn as e = σ/E + 0.002(σ/Y)^14, which passes through the offset point
  const eY = Y / E + 0.002;
  const knee = linspace(0, 1.06, 60).map((s): [number, number] => [((s * Y) / E + 0.002 * s ** 14) * 100, s * Y]);
  const xk = Math.max(eY * 1.35, knee[59][0] / 100) * 100;
  const iNow = knee.filter((q) => q[0] <= f.e * 100).length;
  const eText = `E = ${fmt(d.E, 3)} GPa`;
  const el = plot(282, 202, 222, 190, 'Elastic range, 0.2 % offset', { x: [0, xk], y: [0, Y * 1.3], xl: 'e (%)', yl: 'MPa' }, (to) => [
    ...trace(to, knee, f.e <= 0 ? 0 : (iNow - 1) / 59, ENG),
    line([to(0.2, 0), to(eY * 100, Y), to(Math.min(xk, eY * 100 + ((Y * 0.16) / E) * 100), Y * 1.16)], 'ink', 0.9, { dash: '4 3' }),
    circ(to(eY * 100, Y), 3, 'bg', { stroke: 'ink', w: 1.3 }),
    circ(to((d.dlel / d.l0) * 100, d.Pel / A0), 3, 'bg', { stroke: 'ink', w: 1.3 }),
    txt(to(eY * 100, Y).x - 8, to(0, Y).y - 8, `Y = ${stress(Y)}`, 'end', 'title'),
    // between the elastic line and its parallel, or to the right of both when they stand too close
    to(0.2, 0).x - to(0, 0).x > labelWidth(eText) + 20 ? txt(to((d.dlel / d.l0) * 100, d.Pel / A0).x + 8, to(0, d.Pel / A0).y + 12, eText, 'start', 'title') : txt(to(0.2 + (Y / E) * 45, 0).x + 8, to(0, Y * 0.45).y + 4, eText, 'start', 'title'),
    txt(to(0.2, 0).x + 7, to(0, 0).y - 7, '0.2 %', 'start', 'note'),
  ]);
  const eF = 2 * Math.log(d.d0 / d.df);
  const pN = uniformEnd(at);
  return {
    load: load,
    H: 402,
    shapes: [
      ...tensionRig(f, o, { load, fractured: broken }),
      dim(P(XG, CY + f.profile[0].y), P(f.xR + XG - f.xL + f.gap, CY + f.profile[0].y), -(f.r0 - f.profile[0].y + 22), broken ? `pieces fitted together: l_f = ${fmt(d.lf, 4)} mm` : `gage length l = ${fmt(f.l, 4)} mm`),
      txt(XG, CY - Math.max(f.r0, 16) - 42, `Extensometer, Δl = ${fmt(f.l - d.l0, 3)} mm`, 'start', 'note'),
      ...rec,
      ...el,
      ...neckPanel(512, 202, 236, 190, f, d.d0, eF, Math.log(d.lu / d.l0), load / Math.max(1e-9, A0), o),
    ],
    view: 'Tension test from the raw record, external view',
    scale: f.schematic ? 'Neck length limited by the gage length' : 'Gage section to scale',
    phase: broken ? 'fracture' : f.necking ? 'necking' : 'uniform elongation',
    stages: pN < 0.9 ? [['Uniform elongation', pN], ['Necking', 0.92], ['Fracture', 1]] : [['Uniform elongation', 0.92], ['Fracture', 1]],
    hud: [
      ['Load P', broken ? '0 (broken)' : force(load)],
      ['Engineering stress P/A₀', broken ? '0' : stress(load / A0)],
      ['True stress P/A', broken ? '0' : stress((load / A0) * Math.exp(st.eps))],
      ['Evaluation', `n = ε_u = ${fmt(d.n, 3)}, K = ${stress(d.K)}`],
    ],
  };
}

// ───────────────────────────── compression ─────────────────────────────

interface PressOpts {
  mu: number;
  S: number;
  width: number;
  top: number;
  o: TestDrawOpts;
  labels: boolean;
}

/** Cylinder between hardened platens: left half external, right half in section with the material grid. */
function press(cx: number, yB: number, f: ReturnType<typeof compressionFrame>, { mu, S, width, top, o, labels }: PressOpts): { shapes: Shape[]; yTop: number; rEnd: number; rMid: number } {
  const hp = f.hPx * S;
  const yT = yB - hp;
  const rEnd = f.rEnd * S;
  const ctrl = f.ctrl * S;
  const R = (v: number) => barrelRadius(rEnd, ctrl, v);
  const rMid = R(0.5);
  const r0 = rMid; // widest section
  const vs = linspace(0, 1, 25);
  const side = (s: number) => vs.map((v) => P(cx + s * R(v), yB - v * hp));
  const yPl = yT - f.approachGap * S * 0.9;
  const out: Shape[] = [];
  const e0 = (v: number) => 2 * Math.log((R(v) / S) / (f.r0 || 1));
  const stops = linspace(0, 1, 11).map((v): [number, string] => [v, strainColor(Math.max(0, e0(1 - v)), o.eMax)]);
  const fill: Fill = o.strain ? { g: 'lin', a: P(0, yT), b: P(0, yB), stops } : o.work;
  const full = [...side(-1), ...side(1).reverse()];
  const rightHalf = [P(cx, yB), ...side(1), P(cx, yT)];
  out.push(poly(full, fill));
  if (!o.strain) out.push(poly([P(cx, yB), ...side(-1), P(cx, yT)], turned(cx - r0, cx + r0)));
  // material grid in the section: horizontal planes keep equal volumes, radii scale with the local section
  const planes = compressionPlanes(rEnd, ctrl, 8);
  const grid: Shape[] = [
    ...planes.map((v) => line([P(cx, yB - v * hp), P(cx + R(v), yB - v * hp)], 'edge', 0.8, { op: 0.5 })),
    ...[0.25, 0.5, 0.75].map((q) => line(vs.map((v) => P(cx + q * R(v), yB - v * hp)), 'edge', 0.8, { op: 0.5 })),
  ];
  out.push(clipTo(rightHalf, grid));
  if (mu > 0 && f.inContact) {
    const dz = Math.min(hp / 2, rEnd) * 0.62 * clamp(mu / 0.15, 0.25, 1);
    for (const [y, s] of [[yT, 1], [yB, -1]] as const) out.push(poly([P(cx, y), P(cx + rEnd, y), P(cx + rEnd * 0.55, y + s * dz * 0.62), P(cx, y + s * dz)], 'shade', { op: 0.5 }), line([P(cx + rEnd, y), P(cx + rEnd * 0.55, y + s * dz * 0.62), P(cx, y + s * dz)], 'edge', 0.8, { dash: '3 2' }));
  }
  out.push(poly(full, 'none', { stroke: 'edge', w: 1.2 }));
  // platens, spherical seat, ram, base
  const hw = width / 2;
  out.push(
    box(cx - hw, yPl - 22, width, 22, 'tool', { stroke: 'edge', w: 1.1 }),
    poly([P(cx - 26, yPl - 22), ...arcPts(cx, yPl - 22, 26, Math.PI, 2 * Math.PI, 18), P(cx + 26, yPl - 22)], 'steel', { stroke: 'edge' }),
    poly([P(cx - 40, yPl - 34), P(cx - 23.5, yPl - 34), ...arcPts(cx, yPl - 22, 27, Math.PI + 0.45, 2 * Math.PI - 0.45, 18), P(cx + 23.5, yPl - 34), P(cx + 40, yPl - 34), P(cx + 40, yPl - 58), P(cx - 40, yPl - 58)], 'die', { stroke: 'edge', w: 1.1 }),
    box(cx - 24, top - 60, 48, Math.max(0, yPl - 58 - top + 60), 'steel', { cyl: 'y', stroke: 'edge' }),
    box(cx - hw, yB, width, 22, 'tool2', { stroke: 'edge', w: 1.1 }),
    box(cx - hw * 0.72, yB + 22, width * 0.72, 20, 'die2', { stroke: 'edge', w: 1.1 }),
    axis(P(cx, yPl - 66), P(cx, yB + 48)),
  );
  if (labels) out.push(lead(P(cx + hw - 12, yPl - 10), P(cx + hw + 4, yPl - 40), 'Platen', 'middle'), lead(P(cx - 15, yPl - 34), P(cx - 62, yPl - 46), 'Spherical seat', 'end'));
  return { shapes: out, yTop: yT, rEnd, rMid };
}

export interface CompressionData {
  h0: number;
  hf: number;
  d0: number;
  mu: number;
  K: number;
  n: number;
}

export const compressionScale = (h0: number, hf: number, d0: number, mu: number) => {
  const f = compressionFrame(h0, hf, d0, mu, 1);
  return strainScale(2 * Math.log(barrelRadius(f.rEnd, f.ctrl, 0.5) / f.r0));
};

export function compressionDrawing(d: CompressionData, progress: number, o: TestDrawOpts): TestDrawing {
  const f = compressionFrame(d.h0, d.hf, d.d0, d.mu, progress);
  const yB = 318;
  const cx = 214;
  const S = 1.5;
  const A0 = (Math.PI * d.d0 ** 2) / 4;
  const state = (h: number) => {
    const eps = Math.log(d.h0 / h);
    const Yf = eps > 0 ? d.K * Math.pow(eps, d.n) : 0;
    const A = (A0 * d.h0) / h;
    const r = Math.sqrt(A / Math.PI);
    return { eps, Yf, A, r, F0: Yf * A, F: Yf * A * (1 + (2 * d.mu * r) / (3 * h)) };
  };
  const s = state(f.h);
  const pr = press(cx, yB, f, { mu: d.mu, S, width: Math.max(230, 2.35 * f.rEnd * S), top: 0, o, labels: true });
  const hs = linspace(d.h0, d.hf, 60);
  const end = state(d.hf);
  const u = (d.h0 - f.h) / (d.h0 - d.hf);
  const mm = 1 / (f.scale * S);
  const p1 = plot(428, 12, 320, 184, 'Force over the stroke', { x: [0, (d.h0 - d.hf) * 1.06], y: [0, (end.F / 1000) * 1.18], xl: 'reduction Δh (mm)', yl: 'F (kN)', val: `F = ${f.inContact ? force(s.F) : '0'}` }, (to) => [
    ...(d.mu > 0 ? [line(hs.map((h) => to(d.h0 - h, state(h).F0 / 1000)), 'ink', 1, { dash: '5 3', op: 0.8 }), txt(to(d.h0 - d.hf, 0).x, to(0, end.F0 / 1000).y + 16, 'without friction', 'end', 'note')] : []),
    ...trace(to, hs.map((h) => [d.h0 - h, state(h).F / 1000]), u, ENG),
    dot(to(d.h0 - f.h, s.F / 1000)),
  ]);
  // local pressure whose mean is the slab-method value Y_f(1 + 2μr/3h)
  const pAt = (r: number, q = s, h = f.h) => q.Yf * (1 + (2 * d.mu * (q.r - Math.abs(r))) / h);
  const rE = end.r * 1.12;
  const pMax = pAt(0, end, d.hf) * 1.2;
  const rs = linspace(-s.r, s.r, 41);
  const p2 = plot(428, 206, 320, 182, d.mu > 0 ? 'Platen pressure p = Y_f[1 + 2μ(R − r)/h]' : 'Platen pressure p = Y_f (no friction)', { x: [-rE, rE], y: [0, pMax], xl: 'radius r (mm)', yl: 'MPa' }, (to) =>
    f.inContact
      ? [
          poly([to(-s.r, 0), ...rs.map((r) => to(r, pAt(r))), to(s.r, 0)], 'force', { op: 0.15 }),
          line([to(-s.r, 0), ...rs.map((r) => to(r, pAt(r))), to(s.r, 0)], 'force', 1.8),
          ...rs.filter((_, i) => i % 5 === 0).map((r) => vec(to(r, pAt(r)), to(r, 0), 'force', undefined, 0.9)),
          line([to(-rE, s.Yf), to(rE, s.Yf)], 'ink', 0.9, { dash: '4 3' }),
          txt(to(-rE, 0).x + 4, to(0, pMax).y + 10, `Y_f = ${stress(s.Yf)}`, 'start'),
          txt(to(rE, 0).x, to(0, pMax).y + 10, `mean p = ${stress(s.F / s.A)}`, 'end'),
        ]
      : [txt(to(0, 0).x, to(0, pMax / 2).y, 'no contact yet', 'middle', 'muted')],
  );
  const yM = (pr.yTop + yB) / 2;
  return {
    load: f.inContact ? s.F : 0,
    H: 400,
    shapes: [
      ...pr.shapes,
      dim(P(cx - pr.rEnd, pr.yTop), P(cx - pr.rEnd, yB), -(34 + pr.rMid - pr.rEnd), `h = ${fmt(f.h, 3)} mm`),
      lead(P(cx + pr.rMid, yM), P(Math.min(cx + pr.rMid + 26, 330), yM - 20), `Ø${fmt(2 * pr.rMid * mm, 3)} mm`, 'start'),
      ...(d.mu > 0 && f.inContact && f.eps > 0.02 ? [lead(P(cx + pr.rEnd * 0.4, yB - Math.min(f.hPx * S * 0.12, 16)), P(Math.min(cx + pr.rMid + 26, 330), yB - 26), 'Dead metal', 'start')] : []),
      ...(f.inContact ? [vec(P(cx + 52, 12), P(cx + 52, 50), 'force', undefined, 2.4), txt(cx + 62, 30, force(s.F), 'start', 'title')] : [vec(P(cx + 52, 12), P(cx + 52, 44), 'velocity', undefined, 1.8)]),
      ...scaleBar(112, 388, f.scale * S, 70),
      ...p1,
      ...p2,
    ],
    view: 'Upsetting test, left half external, right half in section',
    scale: 'Specimen to scale',
    phase: f.phase === 'approach' ? 'platen approaches' : 'compression',
    stages: [['Approach', 0.08], [d.mu > 0 ? 'Compression with barrelling' : 'Homogeneous compression', 1]],
    hud: [
      ['Height', `${fmt(f.h, 4)} of ${fmt(d.h0, 4)} mm`],
      ['True strain ε = ln(h₀/h)', fmt(f.eps, 3)],
      ['Flow stress Y_f', stress(s.Yf)],
      ['Force F', f.inContact ? force(s.F) : '0 (no contact)'],
    ],
  };
}

// ───────────────────────────── strain-rate tests ─────────────────────────────

export interface RateData {
  r1: number;
  s1: number;
  r2: number;
  s2: number;
  r3: number;
  s3: number;
  m: number;
  C: number;
}
export const RATE_CYL = { h0: 45, hf: 30, d0: 30, mu: 0.1 };
export const rateScale = () => compressionScale(RATE_CYL.h0, RATE_CYL.hf, RATE_CYL.d0, RATE_CYL.mu);

const seconds = (t: number) => (t >= 3600 ? `${fmt(t / 3600, 3)} h` : t >= 1 ? `${fmt(t, 3)} s` : t >= 1e-3 ? `${fmt(t * 1e3, 3)} ms` : `${fmt(t * 1e6, 3)} µs`);

/** Two upsetting tests at constant true strain rate, shown at equal strain. */
export function rateDrawing(d: RateData, progress: number, o: TestDrawOpts): TestDrawing {
  const { h0, hf, d0, mu } = RATE_CYL;
  const f = compressionFrame(h0, hf, d0, mu, progress);
  const yB = 280;
  const S = 1.12;
  const A = ((Math.PI * d0 * d0) / 4) * (h0 / f.h);
  const sMax = Math.max(d.s1, d.s2);
  const shapes: Shape[] = [];
  for (const [i, cx, rate, sig] of [
    [1, 108, d.r1, d.s1],
    [2, 312, d.r2, d.s2],
  ] as const) {
    const pr = press(cx, yB, f, { mu, S, width: 164, top: 0, o, labels: false });
    shapes.push(...pr.shapes);
    const L = 14 + 30 * (sig / sMax);
    if (f.inContact) shapes.push(vec(P(cx + 48, 60 - L), P(cx + 48, 60), 'force', undefined, 2.2), txt(cx + 46, 72, `F = ${force(sig * A)}`, 'start', 'title'));
    shapes.push(
      txt(cx - 92, 20, `Test ${i}`, 'start', 'title'),
      txt(cx - 92, 34, `ε̇ = ${fmt(rate, 3)} s⁻¹`, 'start'),
      txt(cx, yB + 60, `platen speed v = ε̇h = ${fmt(rate * f.h, 3)} mm/s`, 'middle', 'note'),
      txt(cx, yB + 75, `elapsed time ε/ε̇ = ${f.inContact ? seconds(f.eps / rate) : '0'}`, 'middle'),
    );
  }
  const eE = Math.log(h0 / hf);
  const yMax = Math.max(sMax, d.s3) * 1.2;
  const p1 = plot(428, 12, 320, 184, 'Flow stress at constant strain rate', { x: [0, eE * 1.05], y: [0, yMax], xl: 'true strain ε', yl: 'MPa' }, (to) =>
    [
      { s: d.s1, r: d.r1, c: ENG, live: true },
      { s: d.s2, r: d.r2, c: TRUE, live: true },
      { s: d.s3, r: d.r3, c: 'ink' as Fill, live: false },
    ].flatMap(({ s, r, c, live }) => [
      ...(live ? trace(to, [[0, s], [eE, s]], f.eps / eE, c) : [line([to(0, s), to(eE, s)], c, 1.1, { dash: '5 3' })]),
      txt(to(0, s).x + 6, to(0, s).y - 5, `${fmt(r, 3)} s⁻¹${live ? '' : ' (predicted)'}: ${stress(s)}`, 'start'),
      ...(live && f.inContact ? [dot(to(f.eps, s))] : []),
    ]),
  );
  const rs = [d.r1, d.r2, d.r3].map(Math.log10);
  const ss = [d.s1, d.s2, d.s3].map(Math.log10);
  const x0 = Math.floor(Math.min(...rs) - 0.3);
  const x1 = Math.ceil(Math.max(...rs) + 0.3);
  const line0 = (x: number) => Math.log10(d.C) + d.m * x;
  const yl = Math.min(...ss, line0(x0), line0(x1));
  const yh = Math.max(...ss, line0(x0), line0(x1));
  const pad = Math.max(0.06, (yh - yl) * 0.16);
  const dec = Math.max(1, Math.ceil((x1 - x0) / 6));
  const lineU = clamp((progress - 0.75) / 0.25, 0, 1);
  const p2 = plot(428, 206, 320, 182, 'Log–log plot: σ = Cε̇ᵐ, slope m', { x: [x0, x1], y: [yl - pad, yh + pad], xl: 'strain rate ε̇ (s⁻¹)', yl: 'MPa', val: `m = ${fmt(d.m, 3)}`, xt: logTicks(x0, x1).filter((_, i) => i % dec === 0), yt: logTicks(yl - pad, yh + pad) }, (to) => [
    ...(f.inContact ? [line([to(x0, line0(x0)), to(lerp(x0, x1, Math.max(lineU, 0.0001)), line0(lerp(x0, x1, Math.max(lineU, 0.0001))))], 'ink', 1.6)] : []),
    ...(f.inContact ? [circ(to(rs[0], ss[0]), 4, ENG, { stroke: 'bg' }), circ(to(rs[1], ss[1]), 4, TRUE, { stroke: 'bg' }), txt(to(rs[0], 0).x + 8, to(0, ss[0]).y + 14, 'test 1', 'start'), txt(to(rs[1], 0).x + 8, to(0, ss[1]).y + 14, 'test 2', 'start')] : []),
    ...(lineU > 0.98 ? [circ(to(rs[2], ss[2]), 4, 'bg', { stroke: 'force', w: 1.6 })] : []),
  ]);
  return {
    H: 400,
    shapes: [...shapes, line([P(210, 14), P(210, 356)], 'muted', 0.7, { op: 0.5, dash: '2 3' }), ...scaleBar(246, 388, f.scale * S, 70), ...p1, ...p2],
    view: 'Upsetting tests at two strain rates, shown at equal strain',
    scale: 'Specimen 30 × 45 mm, to scale',
    phase: f.inContact ? 'compression at constant true strain rate' : 'approach',
    stages: [['Approach', 0.08], ['Compression at constant ε̇', 0.75], ['Evaluation', 1]],
    hud: [
      ['True strain (both tests)', fmt(f.eps, 3)],
      ['Duration to this strain', `${seconds(f.eps / d.r1)} / ${seconds(f.eps / d.r2)}`],
      ['Flow-stress ratio σ₂/σ₁', fmt(d.s2 / d.s1, 3)],
      ['Model', `σ = ${fmt(d.C, 3)} ε̇^${fmt(d.m, 3)} MPa`],
    ],
  };
}

// ───────────────────────────── torsion ─────────────────────────────

export interface TorsionData {
  r: number;
  t: number;
  l: number;
  T: number; // N·m at the elastic reading
  phiDeg: number;
  turns: number;
  tau: number;
  gamma: number;
  G: number; // GPa
}

export const torsionScale = (d: TorsionData) => strainScale(d.turns > 0 ? (d.r * d.turns * TAU) / d.l : d.gamma);

/** Curved torque arrow around a horizontal shaft (front half of the loop). */
function torqueArrow(x: number, cy: number, ry: number, up: boolean, stroke: Fill = 'force'): Shape[] {
  const a0 = up ? 1.25 : -1.25;
  const pts = Array.from({ length: 25 }, (_, i) => {
    const a = lerp(a0, -a0, i / 24);
    return P(x + 11 * Math.cos(a), cy + ry * Math.sin(a));
  });
  const e = pts[24];
  const b = pts[21];
  const L = Math.hypot(e.x - b.x, e.y - b.y);
  const ux = (e.x - b.x) / L;
  const uy = (e.y - b.y) / L;
  return [line(pts.slice(0, 23), stroke, 2.2), poly([P(e.x + ux * 4, e.y + uy * 4), P(e.x - ux * 6 - uy * 4, e.y - uy * 6 + ux * 4), P(e.x - ux * 6 + uy * 4, e.y - uy * 6 - ux * 4)], stroke)];
}

export function torsionDrawing(d: TorsionData, progress: number, o: TestDrawOpts): TestDrawing {
  const f = torsionFrame(d.r, d.l, d.phiDeg, d.turns, progress);
  const cy = 100;
  const S = Math.min(1.25, 46 / ((d.r + d.t / 2) * f.k));
  const ro = (d.r + d.t / 2) * f.k * S;
  const ri = (d.r - d.t / 2) * f.k * S;
  const L = f.barL * S;
  const cxm = 338;
  const xL = cxm - L / 2;
  const xR = cxm + L / 2;
  const rg = ro + 13;
  const fill: Fill = o.strain ? eCol(o, f.gamma) : o.work;
  const g: Shape[] = [];
  // axial and circumferential lines scribed on the surface: θ grows linearly from the fixed head
  const theta = (x: number) => (f.phi * clamp((x - xL) / L, 0, 1));
  const helix: Shape[] = [];
  for (let i = 0; i < 12; i++) {
    let seg: Pt[] = [];
    const N = Math.max(60, Math.ceil(Math.abs(f.phi) * 12));
    const flush = () => {
      if (seg.length > 1) helix.push(line(seg, i === 0 ? 'accent' : 'edge', i === 0 ? 2 : 0.9, { op: i === 0 ? 1 : 0.6 }));
      seg = [];
    };
    for (let j = 0; j <= N; j++) {
      const x = lerp(xL, xR, j / N);
      const a = (i * TAU) / 12 + 0.12 - theta(x);
      if (Math.sin(a) > 0) seg.push(P(x, cy - ro * Math.cos(a)));
      else flush();
    }
    flush();
  }
  const rings = linspace(0, 1, 9).slice(1, 8).map((u) => line([P(lerp(xL, xR, u), cy - ro), P(lerp(xL, xR, u), cy + ro)], 'edge', 0.8, { op: 0.6 }));
  const fil = (x: number, s: 1 | -1) => Array.from({ length: 9 }, (_, i) => {
    const a = (i / 8) * (Math.PI / 2);
    return P(x + s * 16 * Math.sin(a), ro + (rg - ro) * (1 - Math.cos(a)));
  });
  const half = [P(xL - 80, rg), ...fil(xL, -1).reverse(), ...fil(xR, 1), P(xR + 80, rg)];
  const closed = (pts: Pt[]) => [...pts.map((q) => P(q.x, cy - q.y)), ...pts.map((q) => P(q.x, cy + q.y)).reverse()];
  const body = [poly(closed(half), fill, { stroke: 'edge', w: 1.1, ...(o.strain ? {} : { cyl: 'x' as const }) }), ...rings, ...helix, ...[-1, 1].map((s) => line([P(xL - 80, cy + s * ri), P(xR + 80, cy + s * ri)], 'edge', 0.9, { dash: '5 3', op: 0.75 }))];
  // grips in section (top and bottom), rotating head with its surface marks
  const head = (x: number, dir: 1 | -1): Shape[] => {
    const q = (a: number, b: number) => P(x + dir * a, cy + b);
    const marks = dir > 0 ? linspace(0, 5, 6).map((i) => (i * TAU) / 6 - f.phi) : [];
    return [
      poly([q(20, -rg - 20), q(84, -rg - 20), q(84, rg + 20), q(20, rg + 20)], 'steel', { cyl: 'x', stroke: 'edge', w: 1.1 }),
      ...marks.filter((a) => Math.sin(a) > 0.02).map((a, i) => line([q(26, -(rg + 20) * Math.cos(a)), q(78, -(rg + 20) * Math.cos(a))], i < 0 ? 'accent' : 'edge', 1, { op: 0.55 * Math.sin(a) + 0.1 })),
      box(Math.min(x + dir * 84, x + dir * 112), cy - rg * 0.62, 28, rg * 1.24, 'frame', { cyl: 'x', stroke: 'edge', w: 1.1 }),
    ];
  };
  const xB = xL + L * 0.56;
  if (f.broken) {
    const fr = (s: number) => [P(xB, cy - ro - 24), P(xB + 1.6, cy - ro * 0.5), P(xB - 1.6, cy), P(xB + 1.6, cy + ro * 0.5), P(xB, cy + ro + 24), P(s < 0 ? -50 : 800, cy + ro + 24), P(s < 0 ? -50 : 800, cy - ro - 24)];
    const edge = line([P(xB, cy - ro), P(xB + 1.6, cy - ro * 0.5), P(xB - 1.6, cy), P(xB + 1.6, cy + ro * 0.5), P(xB, cy + ro)], 'edge', 1.3);
    g.push(clipTo(fr(-1), body), edge, { k: 'group', tf: `translate(${f.gap} 0)`, shapes: [clipTo(fr(1), body), edge, ...head(xR, 1)] });
  } else g.push(...body, ...head(xR, 1));
  g.push(...head(xL, -1));
  g.push(box(xL - 130, cy - rg - 30, 18, 2 * rg + 60, 'die2', { stroke: 'edge', w: 1.1 }), axis(P(xL - 140, cy), P(xR + 150, cy)));
  g.push(dim(P(xL, cy + ro), P(xR, cy + ro), -22, `l = ${fmt(d.l, 4)} mm`), txt(xL - 52, cy - rg - 28, 'Fixed head', 'middle', 'note'), txt(xR + 52 + f.gap, cy - rg - 28, 'Rotating head', 'middle', 'note'));
  g.push(...torqueArrow(xR + 124 + f.gap, cy, rg * 0.62 + 16, true, f.broken ? 'muted' : 'force'));
  const phiTxt = f.phiTrue < Math.PI ? `${fmt((f.phiTrue * 180) / Math.PI, 3)}°` : `${fmt(f.phiTrue / TAU, 3)} turns`;
  g.push(txt(xR + 146 + f.gap, cy - 6, f.broken ? 'T = 0' : f.plastic ? 'T past the reading' : `T = ${fmt(d.T * f.torque, 3)} N·m`, 'start', 'title'), txt(xR + 146 + f.gap, cy + 10, `φ = ${phiTxt}`, 'start'));
  if (f.exaggerate > 1.01) g.push(txt(xR + 146, cy + 26, `drawn ×${fmt(f.exaggerate, 3)}`, 'start', 'note'));

  const y = 206;
  const h = 186;
  // tube section with the shear flow
  const c1 = P(78, y + 104);
  const k1 = 54 / (d.r + d.t / 2);
  const sec: Shape[] = [poly(arcPts(c1.x, c1.y, 54, 0, TAU, 48), fill, { holes: [arcPts(c1.x, c1.y, Math.max(1, (d.r - d.t / 2) * k1), 0, TAU, 48)], stroke: 'edge' }), axis(P(c1.x - 62, c1.y), P(c1.x + 62, c1.y)), axis(P(c1.x, c1.y - 62), P(c1.x, c1.y + 62))];
  if (f.torque > 0.02 && !f.broken)
    for (let i = 0; i < 8; i++) {
      const a = (i * TAU) / 8 + 0.2;
      const q = P(c1.x + 40 * Math.cos(a), c1.y + 40 * Math.sin(a));
      const L2 = 11 + 9 * f.torque;
      sec.push(vec(P(q.x - (Math.sin(a) * -L2) / 2, q.y - (Math.cos(a) * L2) / 2), P(q.x + (Math.sin(a) * -L2) / 2, q.y + (Math.cos(a) * L2) / 2), 'force', undefined, 1.5));
    }
  sec.push(
    line([c1, P(c1.x + (d.r * k1) * Math.cos(-0.8), c1.y + d.r * k1 * Math.sin(-0.8))], 'ink', 0.9),
    txt(146, y + 46, `r = ${fmt(d.r, 3)} mm`, 'start'),
    txt(146, y + 62, `t = ${fmt(d.t, 3)} mm`, 'start'),
    txt(146, y + 88, 'τ = T/(2πr²t)', 'start', 'note'),
    txt(146, y + 104, f.broken ? '= 0' : `= ${stress(d.tau * f.torque)}${f.plastic ? '*' : ''}`, 'start', 'title'),
    txt(146, y + 130, 'γ = rφ/l', 'start', 'note'),
    txt(146, y + 146, `= ${fmt(f.gamma, 3)}`, 'start', 'title'),
    ...(f.plastic && !f.broken ? [txt(146, y + 172, '* elastic reading', 'start', 'note')] : []),
  );
  // Mohr's circle of pure shear
  const c2 = P(386, y + 103);
  const rm = f.broken ? 0 : 58 * f.torque;
  const mohr: Shape[] = [
    vec(P(c2.x - 88, c2.y), P(c2.x + 92, c2.y), 'ink', undefined, 0.9),
    vec(P(c2.x, c2.y + 72), P(c2.x, c2.y - 74), 'ink', undefined, 0.9),
    txt(c2.x + 92, c2.y + 13, 'σ', 'end', 'note'),
    txt(c2.x + 8, c2.y - 68, 'τ', 'start', 'note'),
  ];
  if (rm > 2)
    mohr.push(
      circ(c2, rm, ENG, { op: 0.12 }),
      circ(c2, rm, undefined, { stroke: ENG, w: 1.8 }),
      dot(P(c2.x, c2.y - rm)),
      dot(P(c2.x, c2.y + rm)),
      circ(P(c2.x + rm, c2.y), 3, 'bg', { stroke: 'ink', w: 1.3 }),
      circ(P(c2.x - rm, c2.y), 3, 'bg', { stroke: 'ink', w: 1.3 }),
      txt(c2.x + rm + 6, c2.y - 7, 'σ₁ = τ', 'start'),
      txt(c2.x - rm - 6, c2.y - 7, 'σ₃ = −τ', 'end'),
    );
  mohr.push(txt(500, y + h - 8, f.broken ? 'τ = 0, broken' : f.plastic ? `τ at the reading ${stress(d.tau)}` : `τ = ${stress(d.tau * f.torque)}`, 'end', 'title'));
  const gE = d.gamma * 1.25;
  const p3 = plot(514, y, 234, h, 'Elastic range, slope G', { x: [0, gE * 1000], y: [0, d.tau * 1.3], xl: 'γ (10⁻³)', yl: 'MPa', val: `G = ${fmt(d.G, 3)} GPa` }, (to) => [
    ...trace(to, [[0, 0], [d.gamma * 1000, d.tau]], f.torque, ENG),
    ...(f.plastic ? [circ(to(d.gamma * 1000, d.tau), 4, 'bg', { stroke: 'ink', w: 1.4 }), txt(to(d.gamma * 1000, 0).x - 8, to(0, d.tau).y - 8, 'elastic reading', 'end')] : [dot(to(d.gamma * 1000 * f.torque, d.tau * f.torque))]),
  ]);
  return {
    H: 402,
    shapes: [...g, ...inset(12, y, 242, h, 'Tube section with shear stress', sec), ...inset(262, y, 244, h, "Mohr's circle, pure shear", mohr), ...p3],
    view: 'Torsion test of a thin-walled tube, external view',
    scale: f.exaggerate > 1.01 ? `Tube to scale, twist drawn ×${fmt(f.exaggerate, 3)}` : 'Tube and twist to scale',
    phase: f.broken ? 'shear fracture across the tube' : f.plastic ? 'plastic twisting' : 'elastic twist',
    stages: d.turns > 0 ? [['Elastic reading', 0.3], ['Plastic twisting', 0.94], ['Fracture', 1]] : [['Elastic loading to the reading', 1]],
    hud: [
      ['Twist φ', phiTxt],
      ['Shear strain γ', fmt(f.gamma, 3)],
      ['Shear stress τ', f.broken ? '0 (broken)' : f.plastic ? `above ${stress(d.tau)}` : stress(d.tau * f.torque)],
      ['Shear modulus', `G = ${fmt(d.G, 3)} GPa`],
    ],
  };
}
