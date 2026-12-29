/** Forming variants: deep drawing, ironing, stretch forming, hydroforming, shear spinning and the formability test. */
import { strainColor, strainScale } from '../../core/colormap';
import { arcPts, offsetPath, type Pt } from '../../core/geometry2d';
import { fmt, fmtScaled, scaleForce } from '../../core/format';
import { DEG, clamp, lerp, linspace } from '../../core/numeric';
import { mirrorX, rect, rotate, type Fill, type Shape } from '../../core/shapes';
import type { ComputeResult, Values } from '../../core/types';
import { num } from '../../core/values';
import { P, TAU, axis, box, circ, clipTo, dim, inset, lead, line, mod, place, poly, scaleBar, sheetBody, txt, vec } from '../../core/tech';
import { outN, stagesOf } from './draw';
import type { SheetParams } from './model';
import { PW, PX, W, bar, chart, crossMarks, rows, type Drawing } from './panels';
import { cupState } from './tools';
import { ERICHSEN, HYDRO_DEPTH, VIEW, capRadius, drawTimeline, erichsenFrame, hydroFrame, hydroTimeline, ironFrame, ironScene, mandrelR, spinFrame, spinScene, stretchFrame, stretchShare } from './scene';

const { cx } = VIEW;

/** Closed outline of a centreline with constant thickness, painted segment by segment when `fills` is given. */
function bodyBy(center: Pt[], t: number, fills?: Fill[]): Shape[] {
  const a = offsetPath(center, t / 2);
  const b = offsetPath(center, -t / 2);
  const outline: Shape = { k: 'poly', pts: [...a, ...[...b].reverse()], fill: fills ? 'none' : 'work', stroke: 'edge', w: 1 };
  if (!fills) return [outline];
  return [...center.slice(1).map((_, i): Shape => ({ k: 'poly', pts: [a[i], a[i + 1], b[i + 1], b[i]], fill: fills[i], stroke: fills[i], w: 0.6 })), outline];
}

// ───────────────────────────── deep drawing ─────────────────────────────

export function drawCup(p: SheetParams, result: ComputeResult, progress: number, strain: boolean): Drawing {
  const Fmax = outN(result, 'F');
  const Fh = outN(result, 'Fh');
  const { dr, DR, sc0, sc, s, tD, tool, stroke, us, Fu, Fcrit, tearAt, f, u, prof, Fnow, amp, dieDepth, outer, yP } = cupState(p, Fmax, progress);
  const X = (x: number) => 250 + x * s;
  const Yd = 112;
  const Y = (y: number) => Yd + y * s;
  const m = (q: Pt) => P(X(q.x), Y(q.y));
  const t = tD * s;
  const eMax = strainScale(Math.log(DR));
  // the torn bottom keeps moving with the punch
  let wall = prof.pts.map(m);
  let from = prof.from;
  const pieces: { pts: Pt[]; from: number[] }[] = [];
  if (f.torn) {
    const yCut = prof.yPunch - tool.rc;
    const iCut = Math.max(2, prof.pts.findIndex((q) => q.y < yCut));
    const dy = (u - tearAt) * stroke * s;
    pieces.push({ pts: prof.pts.slice(0, iCut).map((q) => P(X(q.x), Y(q.y) + dy)), from: prof.from.slice(0, iCut) });
    wall = prof.pts.slice(iCut + 1).map(m);
    from = prof.from.slice(iCut + 1);
  }
  const fillsOf = (pts: Pt[], fr: number[]) => pts.slice(1).map((q, i) => strainColor(Math.abs(Math.log(Math.max(1e-9, (fr[i] + fr[i + 1]) / 2) / Math.max(1e-9, ((pts[i].x + q.x) / 2 - 250) / s))), eMax) as Fill);
  const half = (pts: Pt[], fr: number[]) => {
    const full = [...mirrorX(pts, 250).reverse(), ...pts.slice(pts[0].x <= 250.01 ? 1 : 0)];
    const ff = [...[...fr].reverse(), ...fr.slice(pts[0].x <= 250.01 ? 1 : 0)];
    return strain ? bodyBy(full, t, fillsOf(full.map((q) => P(Math.abs(q.x - 250) + 250, q.y)), ff)) : bodyBy(full, t);
  };
  const parts: Shape[] = [];
  if (f.torn) {
    parts.push(...pieces.flatMap((q) => half(q.pts, q.from)));
    for (const sg of [-1, 1]) parts.push(...bodyBy(sg > 0 ? wall : mirrorX(wall, 250), t, strain ? fillsOf(wall, from) : undefined));
  } else parts.push(...half(wall, from));
  // material rings of the flat blank, carried along the section
  const marks: Shape[] = [];
  for (let j = 1; j < 9; j++) {
    const r = (tool.r0 * j) / 9;
    const i = prof.from.findIndex((v, n) => n > 0 && v >= r);
    if (i < 1 || (f.torn && prof.pts[i].y > prof.yPunch - tool.rc - 0.5)) continue;
    const a = prof.pts[i - 1];
    const b = prof.pts[i];
    const w = (r - prof.from[i - 1]) / Math.max(1e-9, prof.from[i] - prof.from[i - 1]);
    const q = m(P(lerp(a.x, b.x, w), lerp(a.y, b.y, w)));
    const L = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const n = P((-(b.y - a.y) / L) * (t / 2 - 0.6), ((b.x - a.x) / L) * (t / 2 - 0.6));
    for (const sg of [-1, 1]) marks.push(line([P(250 + sg * (q.x - 250) - sg * n.x, q.y - n.y), P(250 + sg * (q.x - 250) + sg * n.x, q.y + n.y)], 'shade', 0.9, { op: 0.75 }));
  }
  const dieR = [P(outer, 0), P(tool.rDie + tool.Rd, 0), ...arcPts(tool.rDie + tool.Rd, tool.Rd, tool.Rd, -Math.PI / 2, -Math.PI, 8), P(tool.rDie, dieDepth), P(outer, dieDepth)].map(m);
  const punchR = [P(tool.rp, yP - 70 / s), P(tool.rp, yP - tool.rc), ...arcPts(tool.rp - tool.rc, yP - tool.rc, tool.rc, 0, Math.PI / 2, 8), P(0, yP)].map(m);
  const punch = [...punchR, ...mirrorX(punchR, 250).reverse()];
  const hTop = Y(-tD) - f.holderDrop * 0.6 - 22;
  const hIn = tool.rDie + tD * 0.6;
  const holderR = [P(hIn, 0), P(outer - 6 / s, 0)].map(m);
  const g: Shape[] = [
    box(X(-outer) - 10, Y(dieDepth), (outer * 2 * s) + 20, 60, 'steel', { stroke: 'edge' }),
    poly(dieR, 'die', { stroke: 'edge', w: 1.2 }),
    poly(mirrorX(dieR, 250), 'die', { stroke: 'edge', w: 1.2, at: P(X(-outer), Y(0)) }),
    ...parts,
    ...marks,
    ...[-1, 1].map((sg) => {
      const a = holderR[0].x;
      const b = holderR[1].x;
      const xa = sg > 0 ? a : 500 - b;
      return box(xa, hTop, b - a, 22, 'die2', { stroke: 'edge', w: 1.1 });
    }),
    box(234, Y(yP) - 470, 32, 400 + 70 - 0, 'steel', { cyl: 'y', stroke: 'edge' }),
    poly(punch, 'tool', { stroke: 'edge', w: 1.2, at: P(250, Y(yP)) }),
    axis(P(250, 4), P(250, Y(dieDepth) + 40)),
  ];
  // the flat blank before drawing (phantom line) and its diameter
  if (prof.D < p.Db - 0.5) for (const sg of [-1, 1]) g.push(line([P(250 + sg * (prof.D / 2) * s, Y(-tD / 2)), P(250 + sg * tool.r0 * s, Y(-tD / 2))], 'ink', 0.8, { dash: '10 3 2 3 2 3', op: 0.7 }));
  g.push(dim(P(X(-tool.r0), hTop), P(X(tool.r0), hTop), 14, ''), txt((X(tool.rp) + X(outer) - 30) / 2 + 2, hTop - 19, `D₀ = ${fmt(p.Db, 4)} mm`, 'middle'));
  if (Fnow > 0) g.push(vec(P(250, 14), P(250, 48), 'force', undefined, 2.6), txt(272, 34, 'F', 'start'));
  for (const sg of [-1, 1]) g.push(vec(P(250 + sg * (outer - 30 / s) * s, hTop - 28), P(250 + sg * (outer - 30 / s) * s, hTop - 2), 'force', undefined, 1.6));
  g.push(
    txt(X(outer) - 24, hTop - 18, 'F_h', 'start'),
    lead(P(238, 40), P(214, 28), 'Punch', 'end'),
    lead(P(X(-outer) + 30, hTop + 8), P(X(-outer) + 6, hTop - 26), 'Blank holder', 'start'),
    lead(P(X(-outer) + 22, Y(dieDepth * 0.6)), P(X(-outer) + 4, Y(dieDepth) + 24), 'Draw die', 'start'),
  );
  if (prof.flange && u > 0.02 && !f.torn) g.push(lead(P(X(tool.rDie + tool.Rd) + (prof.D / 2 - tool.rDie - tool.Rd) * s * 0.5, Y(-tD / 2)), P((X(tool.rDie) + X(outer)) / 2, Y(dieDepth * 0.35)), 'Hoop compression', 'middle'));
  if (f.torn) g.push(txt(250, Y(prof.yPunch) + 34, 'Wall torn at the punch radius', 'middle', 'title'));
  // plan view of the flange with ears (amplitude exaggerated)
  const pc = P(PX + 72, 221);
  const kP = 48 / tool.r0;
  const ring = (r: (a: number) => number) => Array.from({ length: 96 }, (_, i) => {
    const a = (i * TAU) / 96;
    return P(pc.x + r(a) * kP * Math.cos(a), pc.y + r(a) * kP * Math.sin(a));
  });
  const plan: Shape[] = [
    poly(ring(() => tool.r0), 'none', { stroke: 'ink', w: 0.8, dash: '6 3' }),
    poly(ring((a) => Math.max(tool.rp, prof.D / 2 + amp * Math.cos(4 * a))), 'work', { stroke: 'edge', holes: [ring(() => tool.rp)] }),
    poly(ring(() => tool.rp), 'tool', { stroke: 'edge', at: pc }),
    poly(ring(() => tool.rDie + tool.Rd), 'none', { stroke: 'ink', w: 0.6, dash: '3 2' }),
    axis(P(pc.x - 54, pc.y), P(pc.x + 54, pc.y)),
    axis(P(pc.x, pc.y - 52), P(pc.x, pc.y + 54)),
    vec(P(pc.x + 78, pc.y + 44), P(pc.x + 112, pc.y + 44), 'ink', undefined, 1.1),
    txt(pc.x + 117, pc.y + 48, 'RD', 'start', 'note'),
    txt(PX + 150, 188, `ΔR = ${fmt(dr.dR, 3)}`, 'start'),
    txt(PX + 150, 204, Math.abs(dr.dR) < 1e-9 ? 'no ears' : dr.dR > 0 ? 'ears at 0°, 90°' : 'ears at 45°', 'start', 'note'),
    txt(PX + 150, 220, `R̄ = ${fmt(dr.Rbar, 3)}`, 'start'),
    txt(PX + 150, 236, 'ears exaggerated', 'start', 'note'),
  ];
  const lo = 1;
  const hi = Math.max(dr.LDR, DR) + 0.35;
  const gx = (v: number) => PX + 14 + ((v - lo) / (hi - lo)) * (PW - 28);
  const ok = DR <= dr.LDR;
  return {
    H: 388,
    shapes: [
      clipTo(rect(0, 0, 498, 388), g),
      ...scaleBar(494, 380, s, 70),
      ...chart(PX, 12, PW, 132, 'Punch force against travel', {
        xMax: stroke,
        yMax: Math.max(Fmax, Fcrit) * 1.14,
        curves: [{ pts: us.map((q, i): [number, number] => [q * stroke, f.torn && q > tearAt ? 0 : Fu[i]]) }],
        now: [Math.min(u, 1) * stroke, Fnow],
        area: true,
        nowText: `F = ${fmtScaled(scaleForce(Fnow), 3)}`,
        h: [{ y: Fcrit, text: `wall limit (LDR ${fmt(dr.LDR, 3)})`, c: 'force', left: false, below: Fcrit > Fmax * 0.95 ? false : true }],
        xText: `travel ${fmt(stroke * (tD === p.t ? 1 : 1), 3)} mm`,
        x0Text: `F_max = ${fmtScaled(scaleForce(Fmax))}`,
      }),
      ...inset(PX, 152, PW, 128, 'Plan of the blank, flange now', plan),
      ...inset(PX, 288, PW, 88, 'Drawing ratio against the limit', [
        box(gx(lo), 324, gx(dr.LDR) - gx(lo), 10, 'velocity', { op: 0.25 }),
        box(gx(dr.LDR), 324, gx(hi) - gx(dr.LDR), 10, 'force', { op: 0.25 }),
        box(gx(lo), 324, gx(hi) - gx(lo), 10, 'none', { stroke: 'edge', w: 0.8 }),
        line([P(gx(DR), 318), P(gx(DR), 340)], 'ink', 2),
        txt(gx(DR), 352, `D₀/D_p = ${fmt(DR, 3)}`, gx(DR) > PX + PW - 60 ? 'end' : gx(DR) < PX + 60 ? 'start' : 'middle'),
        txt(gx(dr.LDR), 318, 'LDR', 'middle', 'note'),
        txt(PX + 12, 368, ok ? 'one draw is possible' : 'exceeds the LDR: the wall tears', 'start', ok ? 'note' : 'title'),
        txt(PX + PW - 12, 368, p.Db - p.Dp < 5 * p.t ? 'no holder needed' : 'holder needed', 'end', 'note'),
      ]),
    ],
    view: 'Axial section, deep drawing of a cylindrical cup',
    scale: sc0.tPx > p.t * s + 0.01 ? 'Thickness enlarged, otherwise to scale' : 'To scale',
    phase: f.phase,
    eMax,
    strainNote: `Hoop strain ln(r₀/r), largest at the rim: ln(D₀/D_p) = ${fmt(Math.log(DR), 3)}`,
    stages: stagesOf(drawTimeline, { clamp: 'Clamp', draw: f.torn || sc.tears ? 'Draw, wall tears' : 'Draw' }),
    hud: [
      ['D₀/D_p', `${fmt(DR, 3)} (LDR ${fmt(dr.LDR, 3)})`],
      [f.torn ? 'Torn' : 'Punch travel', f.torn ? `at ${fmt(tearAt * stroke, 3)} mm travel` : `${fmt(Math.min(u, 1) * stroke, 3)} of ${fmt(stroke, 3)} mm`],
      ['Flange Ø now', prof.flange ? `${fmt(prof.D, 4)} mm` : 'drawn in'],
      ['Punch force now', fmtScaled(scaleForce(Fnow))],
      ['Blank holder', fmtScaled(scaleForce(Fh))],
    ],
  };
}

// ───────────────────────────── ironing ─────────────────────────────

export function drawIron(p: SheetParams, result: ComputeResult, progress: number, strain: boolean): Drawing {
  const sc = ironScene(p.Dp, p.t, p.tIron, p.Hcup0);
  const f = ironFrame(sc, progress);
  const cyI = 118;
  const r = sc.rPunch;
  const t0 = sc.t0Px;
  const t1 = sc.t1Px;
  const xR = sc.xRing;
  const eps = Math.log(sc.A0 / sc.A1);
  const eMax = strainScale(eps);
  const thick: Fill = strain ? (strainColor(0, eMax) as Fill) : 'work';
  const thin: Fill = strain ? (strainColor(eps, eMax) as Fill) : 'work';
  const xTouch = xR - (14 * (t0 - t1)) / (t0 + 3 - t1);
  const rOut = (x: number) => (x <= xTouch ? r + t0 : lerp(r + t0, r + t1, (x - xTouch) / Math.max(1e-6, xR - xTouch)));
  const g: Shape[] = [axis(P(-10, cyI), P(740, cyI))];
  for (const sg of [1, -1]) {
    const Yv = (rad: number) => cyI - sg * rad;
    if (f.xRim < xR - 1e-6) g.push(poly([P(f.xRim, Yv(rOut(f.xRim))), ...(f.xRim < xTouch ? [P(xTouch, Yv(r + t0))] : []), P(xR, Yv(r + t1)), P(xR, Yv(r)), P(f.xRim, Yv(r))], thick, { stroke: 'edge' }));
    g.push(poly([P(xR, Yv(r + t1)), P(f.xNose, Yv(r + t1)), P(f.xNose, Yv(r)), P(xR, Yv(r))], thin, { stroke: 'edge' }));
    g.push(poly([P(xR - 18, Yv(r + t0 + 3)), P(xR - 18, Yv(r + t0 + 4)), P(xTouch, Yv(r + t0 + 0.2)), P(xR, Yv(r + t1)), P(xR + 10, Yv(r + t1)), P(xR + 18, Yv(r + t1 + 3)), P(xR + 18, Yv(r + t0 + 44)), P(xR - 18, Yv(r + t0 + 44))], 'die', { stroke: 'edge', w: 1.2, at: P(xR, cyI) }));
  }
  // material lines: every tenth of the cup height, spread by A₀/A_f once ironed
  const Lmm = (f.ironedMm * sc.A1) / sc.A0;
  for (let j = 1; j < 10; j++) {
    const s = (sc.H0 * j) / 10;
    const x = s < Lmm ? f.xNose - ((s * sc.A0) / sc.A1) * sc.k : xR - (s - Lmm) * sc.k;
    if (x < f.xRim + 1) continue;
    const w = s < Lmm ? t1 : x < xTouch ? t0 : rOut(x) - r;
    for (const sg of [1, -1]) g.push(line([P(x, cyI - sg * (r + 0.6)), P(x, cyI - sg * (r + w - 0.6))], 'shade', 0.9, { op: 0.7 }));
  }
  g.push(
    box(f.xNose, cyI - r - t1, t0, 2 * (r + t1), thick, { stroke: 'edge' }),
    box(-200, cyI - r, f.xNose + 200, 2 * r, 'tool', { stroke: 'edge', w: 1.2, at: P(f.xNose, cyI) }),
    vec(P(f.xNose - 120, cyI), P(f.xNose - 70, cyI), 'force', undefined, 2.6),
    vec(P(f.xNose + t0 + 8, cyI - r - t1 - 14), P(f.xNose + t0 + 48, cyI - r - t1 - 14), 'velocity'),
    txt(f.xNose + t0 + 54, cyI - r - t1 - 10, 'v', 'start'),
    lead(P(xR + 8, cyI + r + t0 + 30), P(xR + 46, cyI + r + t0 + 52), 'Ironing ring', 'start'),
    lead(P(Math.max(60, f.xNose - 160), cyI + r * 0.5), P(Math.max(40, f.xNose - 190), cyI + r + 26), 'Punch', 'middle'),
  );
  // the arrow ends in front of the ring
  if (f.xRim + 4 + 40 * (sc.A1 / sc.A0) < xR - 22) g.push(vec(P(f.xRim + 4, cyI - r - t0 - 14), P(f.xRim + 4 + 40 * (sc.A1 / sc.A0), cyI - r - t0 - 14), 'velocity'), txt(f.xRim, cyI - r - t0 - 10, 'v·A_f/A₀', 'end'));
  // ring detail at the true ratio T₀ : T_f
  const dx = PX - 252;
  const T0 = 36;
  const T1 = (T0 * p.tIron) / p.t;
  const yI = 98;
  const xr = dx + 130;
  const xt = xr - (T0 - T1) / Math.tan(8 * DEG);
  const flowS = progress * 80;
  const det: Shape[] = [
    poly([P(dx + 2, yI - T0), P(xt, yI - T0), P(xr, yI - T1), P(dx + 238, yI - T1), P(dx + 238, yI), P(dx + 2, yI)], 'work', { stroke: 'edge' }),
    ...Array.from({ length: 14 }, (_, i) => {
      const s0 = mod(i * 16 + flowS, 16 * 14) - 16;
      const x = s0 < xt - dx ? dx + s0 : xt + (s0 - (xt - dx)) * (T0 / T1);
      const top = x < xt ? yI - T0 : x < xr ? yI - lerp(T0, T1, (x - xt) / (xr - xt)) : yI - T1;
      return x > dx + 2 && x < dx + 238 ? line([P(x, yI - 0.6), P(x, top + 0.6)], 'shade', 0.9, { op: 0.75 }) : line([P(0, 0), P(0, 0)], 'none', 0);
    }),
    poly([P(xt - 60, yI - T0 - 30), P(xt - 60, yI - T0 - 1), P(xt, yI - T0), P(xr, yI - T1), P(xr + 18, yI - T1), P(xr + 26, yI - T1 - 6), P(xr + 26, yI - T0 - 30)], 'die', { stroke: 'edge', w: 1.1 }),
    box(dx + 2, yI, 236, 14, 'tool', { stroke: 'edge' }),
    dim(P(dx + 30, yI - T0), P(dx + 30, yI), 0.1, ''),
    txt(dx + 36, yI - T0 / 2 + 4, `T₀ = ${fmt(p.t, 3)}`, 'start'),
    dim(P(dx + 222, yI - T1), P(dx + 222, yI), 0.1, ''),
    txt(dx + 216, yI - T1 - 6, `T_f = ${fmt(p.tIron, 3)}`, 'end'),
  ];
  const ir = { eps, Ybar: (p.K * Math.pow(Math.max(eps, 0), p.n)) / (p.n + 1) };
  const sigma = ir.Ybar * eps;
  const Yf = p.K * Math.pow(Math.max(eps, 1e-9), p.n);
  const F = outN(result, 'F');
  const H1 = sc.H1;
  const kH = 76 / Math.max(H1, sc.H0, 1e-9);
  const cupS = (x: number, hMm: number, wMm: number, fill: Fill, label: string): Shape[] => [box(x, 106 - hMm * kH, wMm, hMm * kH, fill, { stroke: 'edge' }), txt(x + wMm / 2, 121, label, 'middle', 'note')];
  const hNow = f.ironedMm + f.thickMm;
  return {
    H: 388,
    shapes: [
      ...inset(PX - 252, 12, 242, 118, 'Ring, true ratio T₀ : T_f', det),
      ...inset(PX, 12, PW, 118, 'Wall stress against flow stress', [
        ...bar(PX + 12, 46, PW - 24, sigma / Math.max(Yf, sigma), 'velocity', 'σ = Ȳ·ε in the ironed wall', `${fmt(sigma, 3)} MPa`),
        ...bar(PX + 12, 82, PW - 24, Yf / Math.max(Yf, sigma), 'force', 'Y_f = K·εⁿ of the ironed wall', `${fmt(Yf, 3)} MPa`),
        txt(PX + 12, 120, sigma < Yf ? 'σ < Y_f: the wall carries the ironing load' : 'σ ≥ Y_f: the wall tears, iron in two rings', 'start', sigma < Yf ? 'note' : 'title'),
      ]),
      ...inset(12, 12, 236, 118, 'Cup height, wall volume constant', [
        ...cupS(40, sc.H0, 34, 'work', `H₀ ${fmt(sc.H0, 3)}`),
        ...cupS(110, hNow, 34, thin, `now ${fmt(hNow, 3)}`),
        ...cupS(180, H1, 34, 'work', `H_f ${fmt(H1, 4)}`),
      ]),
      clipTo(rect(0, 136, W, 252), [place(g, 14, 146)]),
    ],
    view: 'Axial section, ironing of a drawn cup',
    scale: sc.schematic ? 'Wall thickness enlarged' : 'To scale',
    phase: 'ironing',
    eMax,
    strainNote: `Ironed wall ε = ln(A₀/A_f) = ${fmt(eps, 3)}`,
    stages: [['Wall drawn through the ring', 1]],
    hud: [
      ['Wall', `T₀ = ${fmt(p.t, 3)} → T_f = ${fmt(p.tIron, 3)} mm (${fmt((1 - p.tIron / p.t) * 100, 3)} %)`],
      ['Ironed length', `${fmt(f.ironedMm, 4)} of ${fmt(H1, 4)} mm`],
      ['Ironing force', fmtScaled(scaleForce(F))],
      ['Strain ε = ln(A₀/A_f)', fmt(eps, 3)],
    ],
  };
}

// ───────────────────────────── stretch forming ─────────────────────────────

export function drawStretch(p: SheetParams, result: ComputeResult, progress: number, strain: boolean): Drawing {
  const tPx = clamp(5 + Math.sqrt(p.t) * 3, 6, 14);
  const f = stretchFrame(p.wS, p.l0s, p.l1s, tPx, progress);
  const ratio = 1 + stretchShare(progress) * (p.l1s / p.l0s - 1);
  const eps = Math.log(ratio);
  const epsEnd = Math.log(p.l1s / p.l0s);
  const eMax = strainScale(epsEnd);
  const tNow = p.t / ratio;
  const Fof = (l: number) => p.wS * p.t * (p.l0s / l) * p.K * Math.pow(Math.max(Math.log(l / p.l0s), 0), p.n);
  const F = Fof(p.l0s * ratio);
  const fill: Fill = strain ? (strainColor(eps, eMax) as Fill) : 'work';
  const g: Shape[] = [];
  g.push(
    box(cx - 30, f.blockBase + 26, 60, 400, 'steel', { cyl: 'y', stroke: 'edge' }),
    poly([...f.block, P(f.block[f.block.length - 1].x, f.blockBase + 26), P(f.block[0].x, f.blockBase + 26)], 'die', { stroke: 'edge', w: 1.2 }),
    sheetBody(f.sheet, f.thicknessPx, fill),
    ...crossMarks(f.sheet, f.thicknessPx, 30 * f.lengthRatio),
  );
  for (const sg of [-1, 1]) {
    const end = sg < 0 ? f.sheet[0] : f.sheet[f.sheet.length - 1];
    const nxt = sg < 0 ? f.sheet[1] : f.sheet[f.sheet.length - 2];
    const a = Math.atan2(nxt.y - end.y, nxt.x - end.x);
    const ang = sg < 0 ? a : a - Math.PI;
    const jaw = rotate(rect(end.x - (sg < 0 ? 36 : 0), end.y - 16, 36, 32), end, ang);
    const rod = rotate(rect(end.x - (sg < 0 ? 140 : -36), end.y - 7, 104, 14), end, ang);
    // the jaws pull the sheet outwards, along the rods
    const out = rotate([P(end.x + sg * 58, end.y)], end, ang)[0];
    const tip = rotate([P(end.x + sg * 100, end.y)], end, ang)[0];
    g.push(poly(rod, 'steel', { stroke: 'edge' }), poly(jaw, 'tool', { stroke: 'edge', w: 1.1, at: end, rot: (ang * 180) / Math.PI }), ...(F > 0 ? [vec(out, tip, 'force', undefined, 2.2)] : []));
  }
  g.push(
    axis(P(cx, f.blockBase - 110), P(cx, f.blockBase + 60)),
    vec(P(cx + 52, f.blockBase + 80), P(cx + 52, f.blockBase + 40), 'velocity'),
    lead(P(cx - 62, f.blockBase + 16), P(cx - 72, f.blockBase + 66), 'Form block', 'end'),
    lead(P(f.sheet[0].x - 14, f.sheet[0].y), P(f.sheet[0].x - 2, f.sheet[0].y - 54), 'Gripping jaw', 'middle'),
  );
  // the power law rises steeply at the start: points crowd there
  const ls = linspace(0, 1, 60).map((u) => p.l0s + (p.l1s * 1.15 - p.l0s) * u ** 3);
  const es = linspace(0, 1, 60).map((u) => Math.max(epsEnd, p.n) * 1.3 * u ** 3);
  return {
    H: 384,
    shapes: [
      ...chart(12, 10, 240, 116, 'Stretching force, F = L·t·Y_f', { xMin: p.l0s, xMax: p.l1s * 1.15, yMax: Math.max(...ls.map(Fof)) * 1.12, curves: [{ pts: ls.map((l): [number, number] => [l, Fof(l)]) }], now: [p.l0s * ratio, F], area: false, nowText: fmtScaled(scaleForce(F), 3), x0Text: `l₀ = ${fmt(p.l0s, 4)}`, xText: 'length l (mm)', v: [{ x: p.l1s, text: 'l₁', left: true, y: 72 }] }),
      ...chart(260, 10, 240, 116, 'Flow curve, Y_f = K·εⁿ', { xMax: es[es.length - 1], yMax: p.K * Math.pow(es[es.length - 1], p.n) * 1.1, curves: [{ pts: es.map((e): [number, number] => [e, p.K * Math.pow(e, p.n)]) }], now: [eps, p.K * Math.pow(Math.max(eps, 1e-9), p.n)], nowText: `ε = ${fmt(eps, 3)}`, x0Text: '0', xText: 'true strain ε', v: [{ x: p.n, text: 'ε = n: necking', left: true, y: 72 }] }),
      ...rows(508, 10, 240, 116, 'Sheet now', [
        ['length l', `${fmt(p.l0s * ratio, 4)} mm`],
        ['thickness t = t₀·l₀/l', `${fmt(tNow, 4)} mm`],
        ['flow stress Y_f', `${fmt(p.K * Math.pow(Math.max(eps, 1e-9), p.n), 4)} MPa`],
        ['ε against n', `${fmt(eps, 3)} / ${fmt(p.n, 3)}`],
      ], 18),
      clipTo(rect(0, 132, W, 252), [place(g, 20, 110)]),
    ],
    view: 'Side view, stretch forming over a form block',
    scale: f.schematic ? 'Schematic: block travel limited' : 'Schematic, thickness enlarged',
    phase: 'stretching',
    eMax,
    strainNote: `Uniform strain ε = ln(l/l₀) = ${fmt(epsEnd, 3)} at the end`,
    stages: [['Grip, stretch and wrap', 1]],
    hud: [
      ['Length', `${fmt(p.l0s * ratio, 4)} mm (l₀ = ${fmt(p.l0s, 4)}, l = ${fmt(p.l1s, 4)})`],
      ['Strain ε', `${fmt(eps, 3)}${epsEnd > p.n ? ` (n = ${fmt(p.n, 3)}: necking expected)` : ''}`],
      ['Stretching force', `${fmtScaled(scaleForce(F))} now, ${fmtScaled(scaleForce(outN(result, 'F')))} at l`],
    ],
  };
}

// ───────────────────────────── hydroforming ─────────────────────────────

export function drawHydro(p: SheetParams, result: ComputeResult, progress: number, strain: boolean): Drawing {
  const Db = Math.max(p.Db, p.Dp * 1.08);
  const k = Math.min(214 / (Db / 2), 150 / (p.Dp / 2));
  const a = (p.Dp / 2) * k;
  const rb = (Db / 2) * k;
  const tPx = clamp(p.t * k, 3, 12);
  const f = hydroFrame(a, tPx, progress);
  const yS = f.ySheet - tPx / 2;
  const hCav = f.hCav;
  const Rc = capRadius(a, hCav);
  const half = Math.asin(Math.min(1, a / Rc));
  const outer = rb + 26;
  const yBot = f.ySheet + hCav + 46;
  const die = [P(cx - outer, f.ySheet), P(cx - a, f.ySheet), ...arcPts(cx, f.ySheet + hCav - Rc, Rc, Math.PI / 2 + half, Math.PI / 2 - half, 40), P(cx + a, f.ySheet), P(cx + outer, f.ySheet), P(cx + outer, yBot), P(cx + 3, yBot), P(cx + 3, f.ySheet + hCav + 2), P(cx - 3, f.ySheet + hCav + 2), P(cx - 3, yBot), P(cx - outer, yBot)];
  const chamberIn = Math.max(a + 4, rb - 6);
  const sheet = [P(cx - rb, yS), P(cx - chamberIn, yS), ...f.dome, P(cx + chamberIn, yS), P(cx + rb, yS)];
  // membrane: p ∝ σ·t/ρ with σ = K εⁿ (n = 0.2), ε from the area stretch; scaled to the set pressure at the end
  const memb = (u: number) => {
    const hh = (hCav - tPx / (1 + HYDRO_DEPTH ** 2) / 2 + tPx / 2) * u;
    const R = capRadius(a, hh);
    const ar = 1 + (hh / a) ** 2;
    return Number.isFinite(R) ? Math.pow(Math.max(Math.log(ar), 1e-6), 0.2) / ar / R : 0;
  };
  const uu = linspace(0, 1, 41);
  const mEnd = memb(1) || 1;
  const pOf = (u: number) => (p.pForm * memb(u)) / mEnd;
  const pNow = progress < hydroTimeline.end('clamp') ? 0 : pOf(f.u);
  const eps = Math.log(f.areaRatio);
  const eMax = strainScale(Math.log(1 + HYDRO_DEPTH ** 2));
  const fill: Fill = strain ? (strainColor(eps, eMax) as Fill) : 'work';
  const top = f.ySheet - tPx - f.lift;
  const dia = offsetPath(sheet, tPx / 2 + 3);
  const diaTop = offsetPath(sheet, tPx / 2 + 6).map((q) => P(q.x, q.y - f.lift));
  const yRoof = top - 96;
  const g: Shape[] = [
    box(cx - outer - 12, yBot, 2 * outer + 24, 60, 'steel', { stroke: 'edge' }),
    poly(die, 'die', { stroke: 'edge', w: 1.2 }),
    poly([P(cx - chamberIn, yRoof + 16), P(cx + chamberIn, yRoof + 16), ...[...diaTop].reverse().map((q) => P(clamp(q.x, cx - chamberIn, cx + chamberIn), q.y))], 'fluid', { op: 0.85 }),
    sheetBody(sheet, tPx, fill),
    { k: 'poly', pts: [...offsetPath(dia.map((q) => P(q.x, q.y - f.lift)), 3), ...offsetPath(dia.map((q) => P(q.x, q.y - f.lift)), -3).reverse()].map((q) => P(clamp(q.x, cx - chamberIn, cx + chamberIn), q.y)), fill: 'rubber', stroke: 'edge', w: 0.8 },
    poly([P(cx - outer, top - 6), P(cx - chamberIn, top - 6), P(cx - chamberIn, yRoof + 16), P(cx + chamberIn, yRoof + 16), P(cx + chamberIn, top - 6), P(cx + outer, top - 6), P(cx + outer, yRoof), P(cx - outer, yRoof)], 'die2', { stroke: 'edge', w: 1.2 }),
    box(cx - 30, yRoof - 300, 60, 300, 'steel', { cyl: 'y', stroke: 'edge' }),
    box(cx + chamberIn - 40, yRoof - 2, 10, 18, 'bg', { stroke: 'edge', w: 0.8 }),
    axis(P(cx, yRoof - 20), P(cx, yBot + 20)),
  ];
  if (pNow > 0)
    for (let i = 4; i < f.dome.length - 4; i += 6) {
      const q = f.dome[i];
      const nq = f.dome[i + 1];
      const L = Math.hypot(nq.x - q.x, nq.y - q.y) || 1;
      const n = P((nq.y - q.y) / L, -(nq.x - q.x) / L);
      const l = 8 + 18 * (pNow / p.pForm);
      g.push(vec(P(q.x + n.x * (l + tPx), q.y + n.y * (l + tPx) - 9), P(q.x + n.x * (tPx / 2 + 7), q.y + n.y * (tPx / 2 + 7) - 9), 'velocity', undefined, 1.2));
    }
  g.push(
    vec(P(cx + 52, yRoof - 50), P(cx + 52, yRoof - 10), 'force', undefined, 2.4),
    lead(P(cx - outer + 20, yRoof + 6), P(cx - outer + 6, yRoof - 18), 'Pressure chamber', 'start'),
    lead(P(cx - chamberIn + 30, top - 16), P(cx - chamberIn + 64, top - 56), 'Rubber diaphragm', 'start'),
    lead(P(cx - outer + 30, yBot - 16), P(cx - outer + 10, yBot + 22), 'Die', 'start'),
    lead(P(cx + 3, yBot - 10), P(cx + 60, yBot + 22), 'Vent', 'start'),
    dim(P(cx - a, f.ySheet + 4), P(cx + a, f.ySheet + 4), -(hCav + 52), `D_p = ${fmt(p.Dp, 4)} mm`),
  );
  const A = (Math.PI * p.Db ** 2) / 4;
  return {
    H: 388,
    shapes: [
      clipTo(rect(0, 0, 498, 388), [place(g, -110, 76)]),
      ...scaleBar(94, 24, k, 70),
      ...chart(PX, 12, PW, 132, 'Pressure against dome height', { xMax: 1, yMax: p.pForm * 1.15, curves: [{ pts: uu.map((q): [number, number] => [q, pOf(q)]) }], now: [f.u, pNow], area: false, nowText: `${fmt(pNow, 3)} MPa`, x0Text: 'membrane p ∝ σt/ρ', xText: 'dome height', h: [{ y: p.pForm, text: `set ${fmt(p.pForm, 3)} MPa`, left: true, below: true }] }),
      ...inset(PX, 152, PW, 104, 'Press force F = p·πD₀²/4', [...bar(PX + 12, 196, PW - 24, pNow / p.pForm, 'force', 'now', fmtScaled(scaleForce(pNow * A))), txt(PX + 12, 236, `full pressure: ${fmtScaled(scaleForce(outN(result, 'F')))}`, 'start'), txt(PX + 12, 250, `A = ${fmt(A, 4)} mm²`, 'start', 'note')]),
      ...rows(PX, 264, PW, 112, 'Dome now (constant volume)', [
        ['height h', `${fmt(f.h / k, 3)} mm`],
        ['area ratio 1 + (h/a)²', fmt(f.areaRatio, 4)],
        ['mean thickness', `${fmt(p.t / f.areaRatio, 4)} mm`],
        ['D₀/D_p', fmt(p.Db / p.Dp, 3)],
      ], 18),
    ],
    view: 'Axial section, sheet hydroforming (fluid cell)',
    scale: tPx > p.t * k + 0.01 ? 'Thickness enlarged, cavity depth schematic' : 'Cavity depth schematic',
    phase: f.phase,
    eMax,
    strainNote: `Area strain of the dome ln(1 + (h/a)²) = ${fmt(Math.log(1 + HYDRO_DEPTH ** 2), 3)} at the end`,
    stages: stagesOf(hydroTimeline, { clamp: 'Clamp', pressurise: 'Pressurise' }),
    hud: [
      ['Fluid pressure', `${fmt(pNow, 3)} of ${fmt(p.pForm, 3)} MPa`],
      ['Press force now', fmtScaled(scaleForce(pNow * A))],
      ['Dome thinning', `t = ${fmt(p.t / f.areaRatio, 4)} mm`],
    ],
  };
}

// ───────────────────────────── shear spinning ─────────────────────────────

export function drawSpin(p: SheetParams, result: ComputeResult, progress: number, strain: boolean): Drawing {
  const sc = spinScene(p.Db, p.Dp, p.alphaCone, p.t);
  const f = spinFrame(sc, progress);
  const cyS = 118;
  const tf = p.t * Math.sin(p.alphaCone * DEG);
  const eps = Math.log(p.t / tf);
  const eMax = strainScale(eps);
  const mt: Pt[] = linspace(sc.xBase - 60, sc.xTip, 30).map((x) => P(x, cyS - mandrelR(sc, x)));
  const mandrel = [...mt, ...mt.map((q) => P(q.x, 2 * cyS - q.y)).reverse()];
  const rev = f.revs * progress;
  const stripes = [0, 1, 2, 3].map((j) => TAU * rev + (j * Math.PI) / 2).filter((ph) => Math.sin(ph) > 0.08).map((ph) => line(mt.map((q) => P(q.x, cyS - (cyS - q.y) * Math.cos(ph))), 'accent', 1.2, { op: 0.55 * Math.sin(ph) }));
  const n = P(Math.sin(sc.alpha), -Math.cos(sc.alpha));
  const tg = P(-Math.cos(sc.alpha), -Math.sin(sc.alpha));
  const R = f.rollerR;
  const c = f.roller;
  // roller seen edge-on: its rim radius rides on the wall, its axis lies along the cone generatrix
  const Dr = 64;
  const rollerPts = [...arcPts(c.x, c.y, R, Math.atan2(-n.y, -n.x) - Math.PI / 2, Math.atan2(-n.y, -n.x) + Math.PI / 2, 10)];
  const far = P(c.x + n.x * Dr, c.y + n.y * Dr);
  const rollerBody = [...rollerPts, ...arcPts(far.x, far.y, R, Math.atan2(n.y, n.x) - Math.PI / 2, Math.atan2(n.y, n.x) + Math.PI / 2, 10)];
  const mid = P(c.x + (n.x * Dr) / 2, c.y + (n.y * Dr) / 2);
  const wallFill: Fill = strain ? (strainColor(eps, eMax) as Fill) : 'work';
  const flFill: Fill = strain ? (strainColor(0, eMax) as Fill) : 'work';
  const g: Shape[] = [axis(P(sc.xBase - 120, cyS), P(sc.xTip + 170, cyS))];
  g.push(
    box(sc.xBase - 110, cyS - sc.rb - 30, 50, 2 * sc.rb + 60, 'frame', { stroke: 'edge' }),
    poly(mandrel, 'steel', { cyl: 'x', stroke: 'edge', w: 1.2 }),
    ...stripes,
  );
  for (const sg of [1, -1]) {
    const mm = (pts: Pt[]) => (sg > 0 ? pts : pts.map((q) => P(q.x, 2 * cyS - q.y)));
    g.push(sheetBody(mm(f.wall), sc.tWallPx, wallFill, { w: 1.3 }));
    if (f.roller.y > cyS - sc.rb) g.push(sheetBody(mm(f.flange.slice(1)), sc.tPx, flFill), ...(f.flange[0] ? [] : []));
  }
  g.push(
    box(sc.xTip, cyS - sc.r0, sc.tPx, 2 * sc.r0, flFill, { stroke: 'edge' }),
    box(sc.xTip + sc.tPx, cyS - sc.r0 * 0.7, 18, sc.r0 * 1.4, 'steel', { stroke: 'edge' }),
    box(sc.xTip + sc.tPx + 18, cyS - 13, 140, 26, 'steel', { cyl: 'x', stroke: 'edge' }),
    poly(rollerBody, 'steel', { stroke: 'edge', w: 1.1 }),
    line([P(mid.x + tg.x * 26, mid.y + tg.y * 26), P(mid.x - tg.x * 26, mid.y - tg.y * 26)], 'ink', 0.8, { dash: '8 2 2 2' }),
    box(mid.x - 5, mid.y - 200, 10, 200 - Dr * 0.15, 'frame', { stroke: 'edge' }),
    vec(P(c.x + n.x * (Dr + 26) - 30, c.y + n.y * (Dr + 26) - 12), P(c.x + n.x * (Dr + 26) - 30 + tg.x * 34, c.y + n.y * (Dr + 26) - 12 + tg.y * 34), 'velocity', undefined, 1.6),
    lead(P(sc.xTip - 30, cyS + mandrelR(sc, sc.xTip - 30) * 0.4), P(sc.xTip - 40, cyS + sc.rb + 20), 'Mandrel', 'middle'),
    lead(P(sc.xTip + sc.tPx + 60, cyS + 13), P(sc.xTip + sc.tPx + 90, cyS + 40), 'Tailstock', 'start'),
    lead(P(far.x, far.y - 6), P(far.x + 40, Math.max(far.y - 18, -58)), 'Roller', 'start'),
  );
  // sine law at the true angle
  const dx = PX;
  const ox = dx + 40;
  const oy = 100;
  const T = 30;
  const L = 120;
  const law: Shape[] = [];
  // wall: a parallelogram of axial width T₀ sheared along the cone at α to the axis (y up = radius)
  const u = P(Math.cos(sc.alpha), -Math.sin(sc.alpha));
  law.push(
    line([P(ox - 14, oy), P(dx + PW - 10, oy)], 'ink', 0.8, { dash: '10 3 2 3' }),
    poly([P(ox, oy - 2), P(ox + T, oy - 2), P(ox + T + u.x * L, oy - 2 + u.y * L), P(ox + u.x * L, oy - 2 + u.y * L)], 'work', { stroke: 'edge' }),
    poly([P(ox - 8 - T, oy - 2), P(ox - 8, oy - 2), P(ox - 8, oy - 2 + u.y * L), P(ox - 8 - T, oy - 2 + u.y * L)], 'work', { stroke: 'edge', op: 0.45, dash: '3 2' }),
    dim(P(ox, oy + 2), P(ox + T, oy + 2), -10, 't₀'),
    line(arcPts(ox + T, oy - 2, 30, 0, -sc.alpha, 10), 'ink', 0.8),
    txt(ox + T + 34, oy - 6, 'α', 'start'),
    txt(dx + PW - 10, oy - 22, `t_f = t₀ sin α = ${fmt(tf, 3)} mm`, 'end', 'title'),
    txt(dx + PW - 10, oy - 8, `${fmt(p.t, 3)} × sin ${fmt(p.alphaCone, 3)}°`, 'end', 'note'),
  );
  const nRev = (sc.xTip - sc.xBase) / sc.s / Math.max(p.fSpin, 1e-6);
  const as = linspace(10, 85, 40);
  return {
    H: 384,
    shapes: [
      clipTo(rect(0, 0, 498, 384), [place(g, -70, 74)]),
      ...scaleBar(94, 24, sc.s, 70),
      ...inset(PX, 12, PW, 118, 'Sine law, axial width kept', law),
      ...chart(PX, 138, PW, 118, 'Wall thickness against α', { xMin: 10, xMax: 85, yMax: p.t * 1.12, curves: [{ pts: as.map((q): [number, number] => [q, p.t * Math.sin(q * DEG)]) }], now: [p.alphaCone, tf], nowText: `${fmt(tf, 3)} mm`, x0Text: '10°', xText: '85°' }),
      ...rows(PX, 264, PW, 112, 'Pass', [
        ['reduction r', `${fmt((1 - tf / p.t) * 100, 3)} %`],
        ['strain ε = ln(t₀/t_f)', fmt(eps, 3)],
        ['tangential force F_t', fmtScaled(scaleForce(outN(result, 'Ft')))],
        ['revolutions', `${fmt(nRev * progress, 3)} of ${fmt(nRev, 3)}`],
      ], 18),
    ],
    view: 'Axial section, shear spinning of a cone',
    scale: sc.tPx > p.t * sc.s + 0.01 ? 'Thickness enlarged, rotation slowed' : 'To scale, rotation slowed',
    phase: 'spinning',
    eMax,
    strainNote: `Wall ε = ln(t₀/t_f) = ${fmt(eps, 3)}, the flange is not strained`,
    stages: [['Roller traverse, tip to base', 1]],
    hud: [
      ['Wall', `t_f = t₀ sin α = ${fmt(tf, 3)} mm, every radius kept`],
      ['Roller feed', `${fmt(p.fSpin, 3)} mm/rev`],
      ['Tangential force', fmtScaled(scaleForce(outN(result, 'Ft')))],
    ],
  };
}

// ───────────────────────────── formability ─────────────────────────────

export function drawFld(p: SheetParams, values: Values, result: ComputeResult, progress: number): Drawing {
  const e1 = num(values, 'e1Maj');
  const e2 = num(values, 'e2Min');
  const fld0 = num(values, 'fld0');
  const ie = num(values, 'erichsenI');
  const flc = (m2: number) => (m2 < 0 ? fld0 - 0.85 * m2 : fld0 + 0.55 * m2);
  const margin = flc(e2) - e1;
  const k = 3.9;
  const tPx = Math.max(2.5, p.t * k);
  const tE = tPx / k;
  const h = ie * progress;
  const fr = erichsenFrame(tE, h);
  const ox = 150;
  const oy = 176;
  // the ball pushes up through the die: flip the scene's y
  const m = (q: Pt) => P(ox + q.x * k, oy - q.y * k);
  const { ball, bore, edge, blank } = ERICHSEN;
  const crack = progress > 0.97;
  const dieR = [P(bore + edge, 0), ...arcPts(bore + edge, edge, edge, -Math.PI / 2, -Math.PI, 6), P(bore, 24), P(blank + 4, 24), P(blank + 4, 0)].map(m);
  const holdR = [P(bore + 1.6, -tE), P(blank + 4, -tE), P(blank + 4, -tE - 12), P(bore + 1.6, -tE - 12)].map(m);
  const B = m(P(0, fr.ballY));
  const g: Shape[] = [
    poly(dieR, 'die', { stroke: 'edge', w: 1.2 }),
    poly(mirrorX(dieR, ox), 'die', { stroke: 'edge', w: 1.2 }),
    poly(holdR, 'die2', { stroke: 'edge' }),
    poly(mirrorX(holdR, ox), 'die2', { stroke: 'edge' }),
    sheetBody(fr.sheet.map(m), tPx, margin < 0 && progress > 0.6 ? 'work' : 'work'),
    box(ox - 4 * k, B.y + ball * k * 0.6, 8 * k, 200, 'steel', { cyl: 'y', stroke: 'edge' }),
    circ(B, ball * k, 'steel', { stroke: 'edge', ball: true }),
    axis(P(ox, 12), P(ox, 370)),
    dim(P(ox - bore * k, oy + 24 * k), P(ox + bore * k, oy + 24 * k), -12, 'Ø27'),
    lead(P(ox - bore * k - 30, oy + 40), P(ox - bore * k - 40, oy + 80), 'Die', 'end'),
    lead(P(ox - bore * k - 24, oy - tPx - 30), P(ox - bore * k - 30, oy - tPx - 74), 'Blank holder', 'middle'),
    lead(P(ox + ball * k * 0.5, B.y + ball * k * 0.86), P(ox + ball * k + 36, B.y + ball * k + 26), 'Ball Ø20', 'start'),
  ];
  if (h > 0.1) g.push(dim(P(ox - bore * k - 8, oy - tPx / 2), P(ox - bore * k - 8, m(P(0, -(h - tE / 2) * 0 + fr.sheet[Math.floor(fr.sheet.length / 2)].y)).y), 0.1, ''), txt(ox - bore * k - 14, oy - (h * k) / 2, `h = ${fmt(h, 3)}`, 'end'));
  if (crack) {
    const apex = fr.sheet[Math.floor(fr.sheet.length / 2) - 4];
    const q = m(apex);
    g.push(line([P(q.x - 4, q.y - tPx), P(q.x + 1, q.y), P(q.x - 2, q.y + tPx)], 'crack', 1.8));
  }
  // FLD
  const fx = 290;
  const fy = 12;
  const fw = 458;
  const fh = 248;
  const xMin = -40;
  const xMax = 60;
  const yMax = Math.max(80, e1 + 15, flc(xMax) + 5);
  const gx = fx + 40;
  const gy = fy + fh - 26;
  const gw = fw - 56;
  const gh = fh - 64;
  const X = (v: number) => gx + ((v - xMin) / (xMax - xMin)) * gw;
  const Yv = (v: number) => gy - (v / yMax) * gh;
  const e2s = linspace(xMin, xMax, 41);
  const fl = e2s.map((v) => P(X(v), Yv(Math.min(yMax, flc(v)))));
  const fl9 = e2s.map((v) => P(X(v), Yv(Math.min(yMax, 0.9 * flc(v)))));
  const uPath = linspace(0, progress, 24);
  const path = uPath.map((u) => P(X((Math.exp(u * Math.log(1 + e2 / 100)) - 1) * 100), Yv((Math.exp(u * Math.log(1 + e1 / 100)) - 1) * 100)));
  const now = path[path.length - 1];
  const e1n = (Math.exp(progress * Math.log(1 + e1 / 100)) - 1) * 100;
  const e2n = (Math.exp(progress * Math.log(1 + e2 / 100)) - 1) * 100;
  const ray = (sl: number, label: string): Shape[] => {
    const v = sl === Infinity ? 0 : yMax / Math.max(1e-9, Math.abs(sl)) * Math.sign(sl);
    const end = sl === Infinity ? P(X(0), Yv(yMax)) : P(X(clamp(v, xMin, xMax)), Yv(Math.min(yMax, Math.abs(clamp(v, xMin, xMax) * sl))));
    return [line([P(X(0), Yv(0)), end], 'muted', 0.8, { dash: '3 3' }), txt(end.x + (sl < 0 ? 4 : sl === Infinity ? 4 : -4), sl === 1 ? lerp(gy, end.y, 0.6) : end.y + 12, label, sl < 0 || sl === Infinity ? 'start' : 'end', 'note')];
  };
  const fld: Shape[] = [
    poly([...fl, P(X(xMax), Yv(yMax)), P(X(xMin), Yv(yMax))], 'force', { op: 0.1 }),
    poly([...fl9, ...[...fl].reverse()], 'heat', { op: 0.18 }),
    ...ray(-2, 'uniaxial'),
    ...ray(Infinity, 'plane strain'),
    ...ray(1, 'equibiaxial'),
    line(fl, 'force', 1.8),
    line(fl9, 'force', 1, { dash: '5 3' }),
    line([P(gx, gy - gh - 4), P(gx, gy), P(gx + gw + 4, gy)], 'ink', 1),
    line([P(X(0), gy), P(X(0), gy - gh)], 'ink', 0.6, { op: 0.5 }),
    ...[-40, -20, 0, 20, 40, 60].map((v) => txt(X(v), gy + 13, `${v}`, 'middle', 'note')),
    ...[0, 20, 40, 60, 80].filter((v) => v <= yMax).map((v) => txt(gx - 5, Yv(v) + 3.5, `${v}`, 'end', 'note')),
    txt(gx + gw, gy - 6, 'e₂ (%)', 'end', 'note'),
    txt(gx + 6, gy - gh - 2, 'e₁ (%)', 'start', 'note'),
    txt(X(32), Yv(yMax) + 16, 'failure', 'middle', 'title'),
    txt(X(xMax) - 8, gy - 20, 'safe', 'end', 'title'),
    line(path, 'velocity', 2),
    circ(P(X(e2), Yv(e1)), 5.4, 'none', { stroke: 'velocity', w: 1.2 }),
    circ(now, 4.2, margin < 0 && progress > 0.9 ? 'force' : 'velocity', { stroke: 'edge', w: 0.8 }),
    txt(gx + 6, gy - 7, `target (${fmt(e2, 3)}, ${fmt(e1, 3)}) %`, 'start'),
  ];
  // circle grid
  const cg = P(290 + 62, 330);
  const r0 = 22;
  const ell = (c: Pt, a1: number, a2: number) => Array.from({ length: 40 }, (_, i) => P(c.x + a2 * Math.cos((i * TAU) / 40), c.y + a1 * Math.sin((i * TAU) / 40)));
  const grid: Shape[] = [
    poly(ell(cg, r0, r0), 'none', { stroke: 'muted', w: 0.9, dash: '3 3' }),
    poly(ell(cg, r0 * (1 + e1n / 100), r0 * (1 + e2n / 100)), margin < 0 && progress > 0.9 ? 'force' : 'velocity', { op: 0.18, stroke: margin < 0 && progress > 0.9 ? 'force' : 'velocity', w: 1.6 }),
    axis(P(cg.x, cg.y - 40), P(cg.x, cg.y + 40)),
    txt(cg.x + 66, 312, `e₁ = ${fmt(e1n, 3)} %`, 'start'),
    txt(cg.x + 66, 328, `e₂ = ${fmt(e2n, 3)} %`, 'start'),
    txt(cg.x + 66, 344, `thinning ${fmt((1 - 1 / ((1 + e1n / 100) * (1 + e2n / 100))) * 100, 3)} %`, 'start', 'note'),
  ];
  return {
    H: 384,
    shapes: [
      clipTo(rect(0, 0, 282, 384), g),
      ...scaleBar(268, 376, k, 60),
      ...inset(fx, fy, fw, fh, 'Forming-limit diagram (Keeler–Goodwin)', fld),
      ...inset(290, 268, 220, 108, 'Circle grid, d₀ dashed', grid),
      ...rows(518, 268, 230, 108, 'Result', [
        ['forming limit e₁', `${fmt(flc(e2), 3)} %`],
        ['margin FLC − e₁', `${fmt(margin, 3)} %`],
        ['zone', margin < 0 ? 'failure' : margin < 0.1 * flc(e2) ? 'marginal' : 'safe'],
        ['Erichsen index I_E', `${fmt(ie, 3)} mm`],
      ], 18),
    ],
    view: 'Erichsen cupping test and forming-limit diagram',
    scale: tPx > p.t * k + 0.01 ? 'Test to scale, sheet thickness enlarged' : 'Test to scale',
    phase: crack ? 'crack' : 'cupping',
    stages: [['Dome rises to the first crack', 1]],
    hud: [
      ['Dome height', `${fmt(h, 3)} of ${fmt(ie, 3)} mm`],
      ['Strains now', `e₁ = ${fmt(e1n, 3)} %, e₂ = ${fmt(e2n, 3)} %`],
      ['Safety margin', `${fmt(margin, 3)} %${margin < 0 ? ', above the FLC' : ''}`],
      ['Thickness strain ε₃', fmt(Number(result.outputs.find((o) => o.key === 'eps3')?.value ?? 0), 3)],
    ],
  };
}
