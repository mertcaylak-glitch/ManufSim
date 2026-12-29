/** Technical drawings of the indentation tests (Brinell, Vickers, Rockwell C) with the true indenter geometry. Pure, no React. */
import { fmt } from '../../core/format';
import { arcPts, type Pt } from '../../core/geometry2d';
import { clamp, linspace } from '../../core/numeric';
import { rect, type Fill, type Shape } from '../../core/shapes';
import { P, TAU, axis, box, circ, clipTo, dim, group, inset, lead, line, poly, scaleBar, txt, vec } from '../../core/tech';
import { ENG, dot, plot, stress, trace, type TestDrawOpts, type TestDrawing } from './plot';
import { VICKERS_HALF, brinellSurface, hardnessFrame, rockwellCone, rockwellFrame, vickersFrame } from './scene';

const G = 9.81;
const newton = (kgf: number) => (kgf * G >= 1000 ? `${fmt((kgf * G) / 1000, 3)} kN` : `${fmt(kgf * G, 3)} N`);

/** Lines of the undeformed grid pushed down under an indentation of depth profile `h(x)`; the effect fades with depth (qualitative). */
function pressedGrid(x0: number, x1: number, yS: number, H: number, a: number, h: (x: number) => number, rows: number[]): Shape[] {
  const xs = linspace(x0, x1, 61);
  return rows.map((z) => line(xs.map((x) => P(x, Math.min(yS + H, yS + z + h(x) * Math.exp(-z / (0.95 * a))))), 'edge', 0.7, { op: 0.4 }));
}

// ───────────────────────────── Brinell ─────────────────────────────

export interface BrinellData {
  D: number;
  d: number;
  /** Load in kgf. */
  P: number;
  HB: number;
  UTS: number;
  Yann: number;
  Ycw: number;
  Ytest: number;
}

export function brinellDrawing(q: BrinellData, progress: number, o: TestDrawOpts): TestDrawing {
  const f = hardnessFrame(q.D, q.d, progress);
  const S = 86 / f.rBall;
  const R = 86;
  const k = R / (q.D / 2); // px per mm
  const cx = 214;
  const yS = 232;
  const H = 104;
  const a = f.a * S;
  const dep = f.depth * S;
  const bb = f.ballBottom < 0 ? f.ballBottom * 1.05 : f.ballBottom * S;
  const cBall = P(cx, yS + bb - R);
  const aSafe = Math.max(a, 1);
  const depthAt = brinellSurface(f, S);
  const hAt = (x: number) => depthAt(Math.abs(x - cx));
  const xs = [...linspace(30, cx - a, 22), ...linspace(cx - a, cx + a, 41).slice(1, 40), ...linspace(cx + a, 398, 22)];
  const surf = xs.map((x) => P(x, yS + (f.depth > 0.01 ? hAt(x) : 0)));
  const block = [...surf, P(398, yS + H), P(30, yS + H)];
  const g: Shape[] = [poly(block, o.work)];
  const deep: Shape[] = [];
  if (a > 2) {
    const zone = (m: number) => poly(arcPts(cx, yS, a * m, 0, Math.PI, 30), 'heat', { op: 0.13 });
    deep.push(zone(2.0), zone(1.5), zone(1.0), line(arcPts(cx, yS, a * 2.0, 0.02, Math.PI - 0.02, 36), 'heat', 1, { dash: '4 3' }));
  }
  deep.push(...pressedGrid(30, 398, yS, H, aSafe * 1.3, (x) => Math.max(0, hAt(x)), [12, 24, 36, 48, 60, 72, 84, 96]), ...linspace(42, 386, 25).map((x) => line([P(x, yS), P(x, yS + H)], 'edge', 0.7, { op: 0.28 })));
  g.push(clipTo(block, deep), line(surf, 'edge', 1.3), line([surf[0], P(30, yS + H)], 'edge', 1.1), line([surf[surf.length - 1], P(398, yS + H)], 'edge', 1.1));
  g.push(line(Array.from({ length: 24 }, (_, i) => P(30 + i * 16, yS + H + (i % 2 ? 2.5 : -2.5))), 'edge', 0.9));
  // ball and holder
  const pl = cBall.y - R * 0.62;
  g.push(
    circ(cBall, R, 'steel', { stroke: 'edge', w: 1.2, ball: true }),
    poly([P(cx - 60, pl + 8), ...arcPts(cBall.x, cBall.y, R + 0.5, Math.PI + 0.78, 2 * Math.PI - 0.78, 24), P(cx + 60, pl + 8), P(cx + 60, pl - 30), P(cx + 27, pl - 44), P(cx + 27, -60), P(cx - 27, -60), P(cx - 27, pl - 44), P(cx - 60, pl - 30)], 'die', { stroke: 'edge', w: 1.1 }),
    axis(P(cx, 4), P(cx, yS + H + 10)),
  );
  if (f.force > 0.02 && f.inContact) {
    const w = Math.asin(clamp(a / R, 0, 1));
    for (const s of [-0.8, -0.4, 0, 0.4, 0.8]) {
      const t = s * w;
      const n = P(Math.sin(t), Math.cos(t));
      const L = 12 + 22 * f.force;
      g.push(vec(P(cBall.x + n.x * (R - L), cBall.y + n.y * (R - L)), P(cBall.x + n.x * R, cBall.y + n.y * R), 'force', undefined, 1.5));
    }
    g.push(vec(P(cx + 46, 14), P(cx + 46, 14 + 18 + 22 * f.force), 'force', undefined, 2.4), txt(cx + 56, 26, `P = ${fmt(q.P * f.force, 4)} kgf`, 'start', 'title'), txt(cx + 56, 40, newton(q.P * f.force), 'start', 'note'));
  }
  g.push(lead(P(cBall.x - R * 0.72, cBall.y + R * 0.3), P(92, clamp(cBall.y + 8, 40, 150)), `Ball Ø${fmt(q.D, 3)} mm`, 'end'));
  if (a > 3) g.push(dim(P(cx - a, yS), P(cx + a, yS), -(dep + 20), `d = ${fmt((2 * a) / k, 3)} mm`));
  if (dep > 1.5 && f.phase === 'unload' && progress > 0.86) g.push(dim(P(cx + a + 26, yS), P(cx + a + 26, yS + dep), 8, `h = ${fmt(dep / k, 2)} mm`));
  if (a > 14) g.push(lead(P(cx - a * 1.5, yS + a * 1.2), P(40, yS + H + 26), 'Plastic zone (qualitative)', 'start'));

  // measuring microscope
  const px = 440;
  const seen = f.phase === 'unload' && progress > 0.84;
  const mm = Math.min(144 / (1.7 * q.d), 60);
  const Rm = 70;
  const c = P(px + 92, 110);
  const plan: Shape[] = [];
  if (seen) {
    const r = (q.d / 2) * mm;
    plan.push(circ(c, Rm, 'frame', { stroke: 'edge', w: 2, op: 0.5 }), group([
      clipTo(arcPts(c.x, c.y, Rm, 0, TAU, 48), [
        box(px, 32, 190, 160, o.work === 'hot' ? '#d9773a' : o.work),
        circ(c, r * 1.16, undefined, { stroke: 'bg', w: 3, op: 0.35 }),
        circ(c, r, { g: 'rad', c: P(c.x - r * 0.25, c.y - r * 0.25), r: r * 1.15, stops: [[0, '#000', 0.12], [0.7, '#000', 0.38], [1, '#000', 0.62]] }, { stroke: 'edge', w: 1.2 }),
        line([P(c.x - 80, c.y), P(c.x + 80, c.y)], 'edge', 0.7),
        ...Array.from({ length: 2 * Math.floor(Rm / (mm * 0.1)) + 1 }, (_, i) => i - Math.floor(Rm / (mm * 0.1))).filter((i) => mm * 0.1 > 2.2 || i % 5 === 0).map((i) => line([P(c.x + i * mm * 0.1, c.y - (i % 10 === 0 ? 9 : i % 5 === 0 ? 6 : 3.5)), P(c.x + i * mm * 0.1, c.y)], 'edge', 0.6)),
        line([P(c.x - r, c.y - 62), P(c.x - r, c.y + 62)], 'force', 1.1),
        line([P(c.x + r, c.y - 62), P(c.x + r, c.y + 62)], 'force', 1.1),
      ]),
      circ(c, Rm, undefined, { stroke: 'edge', w: 2 }),
    ], { op: clamp((progress - 0.84) / 0.04, 0.02, 1) }));
  } else plan.push(circ(c, Rm, 'frame', { stroke: 'edge', w: 2, op: 0.5 }), txt(c.x, c.y - 2, 'indentation hidden', 'middle', 'note'), txt(c.x, c.y + 12, 'under the ball', 'middle', 'note'));
  plan.push(
    txt(px + 180, 52, 'Diameter read after', 'start', 'note'),
    txt(px + 180, 65, 'unloading', 'start', 'note'),
    txt(px + 180, 92, seen ? `d = ${fmt(q.d, 3)} mm` : 'd = …', 'start', 'title'),
    txt(px + 180, 108, seen ? `d/D = ${fmt(q.d / q.D, 3)}` : '', 'start'),
    txt(px + 180, 134, seen ? `HB = ${fmt(q.HB, 4)}` : 'HB = …', 'start', 'title'),
    txt(px + 180, 148, seen ? 'kgf/mm²' : '', 'start', 'note'),
  );
  const cyc = linspace(0, 1, 81).map((u): [number, number] => [u, hardnessFrame(q.D, q.d, u).force * q.P]);
  const p2 = plot(px, 194, 308, 98, 'Test force (time not to scale)', { x: [0, 1], y: [0, q.P * 1.15], xl: '', yl: '', xt: [[0.35, 'loading'], [0.68, 'dwell 10 to 15 s'], [0.93, 'unload']], yt: [[0, '0'], [q.P, fmt(q.P, 4)]], val: `${fmt(q.P * f.force, 4)} kgf` }, (to) => [...trace(to, cyc, progress, ENG), dot(to(progress, q.P * f.force))]);
  // strengths estimated from the hardness
  const bars: [string, number, Fill][] = [
    ['UTS ≈ 3.5 HB (steels)', q.UTS, 'velocity'],
    ['Y ≈ H/3, cold worked', q.Ycw, 'heat'],
    ['Y ≈ H/5, annealed', q.Yann, 'glue'],
  ];
  const vMax = Math.max(q.UTS, q.Ycw, q.Ytest) * 1.05;
  const bx = px + 12;
  const bw = 284;
  // the values stand clear of the dashed line of the measured strength
  const xY = bx + (bw * q.Ytest) / vMax;
  const xV = q.Ytest > 0 && xY > bx + bw - 52 ? xY - 5 : bx + bw;
  const est: Shape[] = bars.flatMap(([name, v, c2], i) => [txt(bx, 331 + i * 23, name, 'start', 'note'), txt(xV, 331 + i * 23, seen ? stress(v) : '…', 'end'), box(bx, 334 + i * 23, bw, 6, 'muted', { op: 0.18 }), ...(seen ? [box(bx, 334 + i * 23, Math.max(1, (bw * v) / vMax), 6, c2)] : [])]);
  if (q.Ytest > 0 && seen) est.push(line([P(xY, 331), P(xY, 388)], 'force', 1.5, { dash: '4 2' }));
  return {
    H: 406,
    shapes: [...g, ...scaleBar(398, 388, k, 80), ...inset(px, 12, 308, 174, 'Measuring microscope, plan view', plan), ...p2, ...inset(px, 300, 308, 96, q.Ytest > 0 ? `Strength estimates, dashed: measured Y = ${fmt(q.Ytest, 4)} MPa` : 'Strength estimates from the hardness', est)],
    view: 'Brinell test, section through the indentation',
    scale: 'Ball and indentation to scale',
    phase: f.phase,
    stages: [['Approach', 0.15], ['Loading', 0.55], ['Dwell', 0.8], ['Unload, measure d', 1]],
    hud: [
      ['Test force', `${fmt(q.P * f.force, 4)} kgf`],
      ['Contact diameter', `${fmt((2 * a) / k, 3)} mm`],
      ['Brinell hardness', seen ? `HB ${fmt(q.HB, 4)}` : 'measured after unloading'],
      ['Validity 0.24 ≤ d/D ≤ 0.6', `d/D = ${fmt(q.d / q.D, 3)}${q.d / q.D < 0.24 || q.d / q.D > 0.6 ? ', outside' : ', fulfilled'}`],
    ],
  };
}

// ───────────────────────────── Vickers and Rockwell C ─────────────────────────────

export interface VickersData {
  P: number;
  d: number;
  HV: number;
  /** Indentation depth (µm). */
  hV: number;
  HRC: number;
}

export function vickersDrawing(q: VickersData, progress: number, o: TestDrawOpts): TestDrawing {
  const metal: Fill = o.work === 'hot' ? '#d9773a' : o.work;
  const f = vickersFrame(q.d, progress);
  // ── Vickers: section through two opposite faces (136°)
  const X = 12;
  const Wp = 364;
  const Hp = 216;
  const cx = X + 150;
  const yS = 146;
  const k = 190 / q.d; // px per mm
  const half = f.half * k;
  const dep = f.depth * k;
  const yTip = yS + f.tip * k;
  const yB = 12 + Hp;
  const hV = (x: number) => Math.max(0, dep * (1 - Math.abs(x - cx) / Math.max(half, 1e-6)));
  const surf = [P(X, yS), P(cx - half, yS), P(cx, yS + dep), P(cx + half, yS), P(X + Wp, yS)];
  const t = Math.tan(VICKERS_HALF);
  const pyr = (yt: number): Pt[] => {
    const h = 34;
    return [P(cx, yt), P(cx + h * t, yt - h), P(cx + h * t, yt - h - 10), P(cx + 30, yt - h - 24), P(cx - 30, yt - h - 24), P(cx - h * t, yt - h - 10), P(cx - h * t, yt - h)];
  };
  const v: Shape[] = [poly([...surf, P(X + Wp, yB), P(X, yB)], metal)];
  const deep: Shape[] = [];
  if (half > 2) deep.push(poly(arcPts(cx, yS, half * 1.75, 0, Math.PI, 30), 'heat', { op: 0.16 }), line(arcPts(cx, yS, half * 1.75, 0.02, Math.PI - 0.02, 36), 'heat', 1, { dash: '4 3' }));
  deep.push(...pressedGrid(X, X + Wp, yS, 90, Math.max(half, 8), hV, [12, 24, 36, 48, 60, 72]));
  v.push(clipTo([...surf, P(X + Wp, yB), P(X, yB)], deep), line(surf, 'edge', 1.3));
  v.push(
    poly(pyr(yTip), 'resin', { stroke: 'edge', w: 1.2 }),
    line([P(cx, yTip), P(cx - 22, yTip - 44)], 'edge', 0.7, { op: 0.5 }),
    line([P(cx, yTip), P(cx + 22, yTip - 44)], 'edge', 0.7, { op: 0.5 }),
    box(cx - 26, yTip - 220, 52, 162, 'steel', { cyl: 'y', stroke: 'edge' }),
    axis(P(cx, 20), P(cx, yB - 4)),
    line(arcPts(cx, yTip, 30, -Math.PI / 2 - VICKERS_HALF, -Math.PI / 2 + VICKERS_HALF, 20), 'ink', 0.9),
    txt(cx + 34 * t + 8, yTip - 30, '136°', 'start', 'title'),
  );
  if (half > 6) v.push(dim(P(cx - half, yS), P(cx + half, yS), -(dep + 16), `d/√2 = ${fmt((2 * half) / k, 3)} mm`));
  if (dep > 4) v.push(dim(P(cx + half + 8, yS), P(cx + half + 8, yS + dep), 12, `h = ${fmt((dep / k) * 1000, 3)} µm`));
  if (f.force > 0.02) v.push(vec(P(X + Wp - 98, 34), P(X + Wp - 98, 70), 'force', undefined, 2.2), txt(X + Wp - 88, 48, `${fmt(q.P * f.force, 3)} kgf`, 'start', 'title'), txt(X + Wp - 88, 62, newton(q.P * f.force), 'start', 'note'));

  // ── Rockwell C: 120° cone with a 0.2 mm tip
  const r = rockwellFrame(q.HRC, progress);
  const X2 = 384;
  const cx2 = X2 + 120;
  const yS2 = 128;
  const ev = r.dh + r.h0 + r.spring;
  const k2 = Math.min(62 / ev, 330); // px per mm
  const rt = 0.2 * k2;
  const { zT, half: prof, height } = rockwellCone(rt);
  const tipY = yS2 + r.depth * k2;
  const zs = [...linspace(0, zT, 12), ...linspace(zT, 70, 4).slice(1)];
  const cone: Pt[] = [...zs.slice().reverse().map((z) => P(cx2 - prof(z), tipY - z)), ...zs.map((z) => P(cx2 + prof(z), tipY - z))];
  const rTop = prof(70);
  // the indentation keeps the width of the deepest position, its bottom springs back
  const deepest = r.phase === 'reading' ? r.dh + r.h0 + r.spring : Math.max(0, r.depth);
  const wMax = prof(deepest * k2);
  const bottom = Math.max(0, r.depth * k2);
  const ind = wMax > 1 ? linspace(-1, 1, 33).map((s) => {
    const x = Math.abs(s) * wMax;
    return P(cx2 + s * wMax, yS2 + bottom - (height(x) * bottom) / Math.max(1e-6, deepest * k2));
  }) : [];
  const surf2 = [P(X2, yS2), ...ind, P(X2 + Wp, yS2)];
  const b2 = [...surf2, P(X2 + Wp, yB), P(X2, yB)];
  const rw: Shape[] = [
    poly(b2, metal),
    clipTo(b2, pressedGrid(X2, X2 + Wp, yS2, 100, Math.max(wMax, 8), (x) => {
      const s = Math.abs(x - cx2);
      return s < wMax ? bottom * (1 - s / wMax) : 0;
    }, [14, 28, 42, 56, 70, 84])),
    line(surf2, 'edge', 1.3),
    poly([...cone, P(cx2 + rTop, tipY - 78), P(cx2 + 34, tipY - 92), P(cx2 - 34, tipY - 92), P(cx2 - rTop, tipY - 78)], 'resin', { stroke: 'edge', w: 1.2 }),
    box(cx2 - 30, tipY - 292, 60, 200, 'steel', { cyl: 'y', stroke: 'edge' }),
    axis(P(cx2, 20), P(cx2, yB - 4)),
    txt(cx2 + 4, tipY - 46, '120° cone', 'start', 'note'),
  ];
  if (r.force > 0.5) rw.push(vec(P(X2 + Wp - 98, 34), P(X2 + Wp - 98, 70), 'force', undefined, 2.2), txt(X2 + Wp - 88, 48, `${fmt(r.force, 3)} kgf`, 'start', 'title'), txt(X2 + Wp - 88, 62, r.phase === 'minor' || (r.phase === 'reading' && r.force < 11) ? 'minor load' : 'minor + major', 'start', 'note'));
  const ref = yS2 + r.h0 * k2;
  const xl = X2 + Wp - 14;
  if (r.phase !== 'approach' && r.phase !== 'minor') rw.push(line([P(cx2 + wMax + 4, ref), P(xl, ref)], 'ink', 0.9, { dash: '5 3' }), txt(xl, yS2 - 5, 'zero set at 10 kgf', 'end', 'note'));
  if (r.phase === 'reading' && progress > 0.9) {
    const y = yS2 + r.depth * k2;
    rw.push(line([P(cx2 + 2, y), P(xl, y)], 'force', 1, { dash: '5 3' }), dim(P(xl - 82, ref), P(xl - 82, y), 0.1, `Δh = ${fmt(r.dh, 3)} mm`));
  }

  // ── plan view with both diagonals
  const yP = 238;
  const hP = 160;
  const seen = progress > 0.86;
  const c = P(X + 96, yP + 90);
  const hd = 52;
  const plan: Shape[] = [];
  if (seen) {
    const E = [P(c.x - hd, c.y), P(c.x, c.y - hd), P(c.x + hd, c.y), P(c.x, c.y + hd)];
    plan.push(circ(c, 64, 'frame', { stroke: 'edge', w: 2, op: 0.5 }), group([clipTo(arcPts(c.x, c.y, 64, 0, TAU, 48), [
      box(c.x - 70, c.y - 70, 140, 140, metal),
      ...[0.16, 0.3, 0.44, 0.24].map((op, i): Shape => poly([c, E[i], E[(i + 1) % 4]], '#000000', { op })),
      poly(E, 'none', { stroke: 'edge', w: 1.2 }),
      line([E[0], E[2]], 'edge', 0.8),
      line([E[1], E[3]], 'edge', 0.8),
      line([P(c.x - hd, c.y - 60), P(c.x - hd, c.y + 60)], 'force', 1),
      line([P(c.x + hd, c.y - 60), P(c.x + hd, c.y + 60)], 'force', 1),
    ]), circ(c, 64, undefined, { stroke: 'edge', w: 2 })], { op: clamp((progress - 0.86) / 0.04, 0.02, 1) }));
  } else plan.push(circ(c, 64, 'frame', { stroke: 'edge', w: 2, op: 0.5 }), txt(c.x, c.y + 3, 'under the indenter', 'middle', 'note'));
  const tx = X + 184;
  plan.push(
    txt(tx, yP + 46, seen ? `mean diagonal d = ${fmt(q.d, 3)} mm` : 'diagonals not yet visible', 'start', 'title'),
    txt(tx, yP + 68, 'HV = 2P sin 68°/d²', 'start', 'note'),
    txt(tx, yP + 82, `= 1.8544 · ${fmt(q.P, 3)}/${fmt(q.d, 3)}²`, 'start', 'note'),
    txt(tx, yP + 104, seen ? `HV = ${fmt(q.HV, 4)} kgf/mm²` : 'HV = …', 'start', 'title'),
    txt(tx, yP + 124, 'same geometry at every load', 'start', 'note'),
  );
  // ── Rockwell depth record
  const us = linspace(0.15, 1, 80);
  const rec = us.map((u): [number, number] => [u, -Math.max(0, rockwellFrame(q.HRC, u).depth - r.h0)]);
  const dMax = r.dh + r.spring;
  const p2 = plot(X2, yP, Wp, hP, progress > 0.97 ? 'Depth below zero (mm)' : 'Depth below zero (mm), recovery qualitative', { x: [0.15, 1.12], y: [-dMax * 1.15, dMax * 0.18], xl: '', yl: '', xt: [[0.22, 'minor'], [0.45, 'major load on'], [0.675, 'dwell'], [0.9, 'major load off']], yt: [[0, '0'], [-r.dh, `${fmt(r.dh, 3)}`]], val: progress > 0.97 ? `HRC = 100 − Δh/0.002 = ${fmt(q.HRC, 3)}` : undefined }, (to) => [
    line([to(0.15, 0), to(1.12, 0)], 'ink', 0.8, { dash: '5 3' }),
    ...(progress > 0.15 ? trace(to, rec, (progress - 0.15) / 0.85, ENG) : []),
    ...(progress > 0.15 ? [dot(to(progress, -Math.max(0, r.depth - r.h0)))] : []),
    ...(progress > 0.97 ? [vec(to(1.05, 0), to(1.05, -r.dh), 'force', undefined, 1.2), txt(to(1.05, 0).x - 6, to(0, -r.dh * 0.5).y + 4, 'Δh', 'end', 'title')] : []),
  ]);
  return {
    H: 408,
    shapes: [...inset(X, 12, Wp, Hp, 'Vickers, section through opposite faces', [clipTo(rect(X, 30, Wp, Hp - 18), v)]), ...inset(X2, 12, Wp, Hp, 'Rockwell C, axial section', [clipTo(rect(X2, 30, Wp, Hp - 18), rw)]), ...inset(X, yP, Wp, hP, 'Vickers, plan view', plan), ...p2],
    view: 'Vickers (left) and Rockwell C (right) indentation tests',
    scale: `Vickers ${fmt(k / 3.78, 2)}:1, Rockwell ${fmt(k2 / 3.78, 2)}:1`,
    phase: r.phase,
    stages: [['Approach', 0.15], ['Minor load', 0.3], ['Full load', 0.6], ['Dwell', 0.75], ['Unload and read', 1]],
    hud: [
      ['Vickers hardness', seen ? `HV ${fmt(q.HV, 4)}` : 'measured after unloading'],
      ['Vickers depth h = d/7', `${fmt((f.depth) * 1000, 3)} µm`],
      ['Rockwell depth', `${fmt(Math.max(0, r.depth) * 1000, 3)} µm`],
      ['Rockwell C', progress > 0.97 ? `HRC ${fmt(q.HRC, 3)} (Δh = ${fmt(r.dh, 3)} mm)` : `${fmt(r.force, 3)} kgf applied`],
    ],
  };
}
