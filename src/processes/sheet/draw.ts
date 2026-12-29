/**
 * Technical drawings of the sheet-metal variants. Motion comes from the tested frames in scene.ts, every number on the
 * sheet from the solved operation (model.ts and the module outputs).
 */
import type { Pt } from '../../core/geometry2d';
import { fmt, fmtScaled, scaleForce } from '../../core/format';
import { DEG, clamp, lerp, linspace } from '../../core/numeric';
import { mirrorX, rect, type Shape } from '../../core/shapes';
import type { ComputeResult, Values } from '../../core/types';
import { P, axis, box, clipTo, dim, lead, line, panel, place, poly, scaleBar, spring, txt, vec } from '../../core/tech';
import { drawBead, drawRoll, drawU, drawV, drawWipe } from './drawBend';
import { drawCup, drawFld, drawHydro, drawIron, drawSpin, drawStretch } from './drawForm';
import { guillotineArea, type SheetParams } from './model';
import { PW, PX, W, bar, chart, rows, type Drawing } from './panels';
import { NEST_STROKES, VIEW, guillotineFrame, nestFrame, nestLayout, shearFrame, shearTimeline } from './scene';

export { W };
const { cx } = VIEW;

/** An output of the solved operation in N (forces) or as given. */
export function outN(result: ComputeResult, key: string): number {
  const o = result.outputs.find((q) => q.key === key);
  if (!o || typeof o.value !== 'number') return 0;
  return o.value * (o.unit === 'MN' ? 1e6 : o.unit === 'kN' ? 1e3 : 1);
}

export const stagesOf = (tl: { phases: readonly { name: string; end: number }[] }, names: Record<string, string>): [string, number][] => tl.phases.map((q) => [names[q.name] ?? q.name, q.end]);

// ───────────────────────────── blanking and punching ─────────────────────────────

/** One cut edge at the true ratio of clearance and thickness: deformation, cracks, then the four zones of the edge. */
function cutDetail(x: number, y: number, w: number, h: number, a: number, progress: number): Shape[] {
  const T = 58;
  const c = Math.max(0.6, a * T);
  const xp = x + w * 0.6;
  const xd = xp - c;
  const y0 = y + 34;
  const y1 = y0 + T;
  const pen = 0.35 * T * shearTimeline.u(progress, 'penetrate');
  const crack = shearTimeline.u(progress, 'fracture');
  const push = shearTimeline.u(progress, 'push') * (T + 40);
  const at = shearTimeline.at(progress).name;
  const rr = Math.min(0.1 * T, pen * 0.5 + 0.5);
  const quad = (a0: Pt, c0: Pt, b0: Pt, n = 8) => Array.from({ length: n + 1 }, (_, i) => {
    const u = i / n;
    return P((1 - u) ** 2 * a0.x + 2 * u * (1 - u) * c0.x + u * u * b0.x, (1 - u) ** 2 * a0.y + 2 * u * (1 - u) * c0.y + u * u * b0.y);
  });
  const out: Shape[] = [];
  const names: Shape[] = []; // labels of the zones, drawn above the tools
  const separated = at === 'push';
  const yPunch = y0 + pen + push;
  if (!separated) {
    const top = [P(x - 2, y0), ...quad(P(xp - 2.5 * rr, y0), P(xp, y0), P(xp, y0 + pen)), P(x + w + 2, y0 + pen)];
    const bot = [P(x + w + 2, y1 + pen), ...quad(P(xd + 2.5 * rr, y1 + pen), P(xd, y1 + pen), P(xd, y1)), P(x - 2, y1)];
    out.push(poly([...top, ...bot], 'work', { stroke: 'edge', w: 1 }));
    // shear band across the clearance and material lines that step down through it
    out.push(poly([P(xd - 3, y1), P(xp - 3, y0 + pen), P(xp + 3, y0 + pen), P(xd + 3, y1)], 'force', { op: 0.18 }));
    for (const fq of [0.25, 0.5, 0.75]) out.push(line([P(x + 2, y0 + fq * T), P(xd - 4, y0 + fq * T), P(xp + 4, y0 + fq * T + pen), P(x + w - 2, y0 + fq * T + pen)], 'shade', 0.8, { op: 0.7 }));
    if (crack > 0) {
      const m = P((xp + xd) / 2, (y0 + pen + y1) / 2);
      const a0 = P(xp, y0 + pen + 0.1 * T);
      const b0 = P(xd, y1 - 0.08 * T);
      out.push(line([a0, P(lerp(a0.x, m.x, crack), lerp(a0.y, m.y, crack))], 'crack', 1.6), line([b0, P(lerp(b0.x, m.x, crack), lerp(b0.y, m.y, crack))], 'crack', 1.6));
    }
  } else {
    const yb = y0 + 0.35 * T; // end of the burnished band
    const stock = [P(x - 2, y0), ...quad(P(xp - 2.5 * 0.1 * T, y0), P(xp, y0), P(xp, y0 + 0.1 * T)), P(xp, yb), P(xd + 0.5, y1 - 1), P(xd + 1.8, y1 + 2.2), P(xd - 0.6, y1), P(x - 2, y1)];
    out.push(poly(stock, 'work', { stroke: 'edge', w: 1 }));
    out.push(line([P(xp, y0 + 0.1 * T), P(xp, yb)], 'fresh', 2.4), line([P(xp, y0 + 0.1 * T), P(xp, yb)], 'edge', 0.6));
    const dy = pen + push;
    const slug = [P(xp - 0.5, y0 + dy), P(xp - 1.8, y0 + dy - 2.2), P(xd, y1 + dy - 0.35 * T), P(xd, y1 + dy - 0.1 * T), ...quad(P(xd, y1 + dy - 0.1 * T), P(xd, y1 + dy), P(xd + 0.25 * T, y1 + dy)), P(x + w + 2, y1 + dy), P(x + w + 2, y0 + dy)];
    out.push(poly(slug, 'work', { stroke: 'edge', w: 1 }));
    const zones: [number, number, string][] = [
      [y0, y0 + 0.1 * T, 'rollover'],
      [y0 + 0.1 * T, yb, 'burnish'],
      [yb, y1, 'fracture'],
    ];
    const ly = [y0 + 10, y0 + Math.max(22, 0.34 * T), y0 + Math.max(34, 0.74 * T)];
    zones.forEach(([a0, b0, name], i) => names.push(line([P(x + 16, a0 + 1), P(x + 16, b0 - 1)], 'ink', 1.2), line([P(x + 17, (a0 + b0) / 2), P(x + 21, ly[i] - 3.5)], 'ink', 0.6), txt(x + 23, ly[i], name, 'start', i === 1 ? undefined : 'note')));
    out.push(txt(x + 22, y1 + 14, 'burr', 'start', 'note'), line([P(x + 50, y1 + 10), P(xd + 1, y1 + 2)], 'ink', 0.6));
  }
  // tools: punch above right, die below left (no penetration: the die face is the lower sheet surface)
  out.push(
    poly([P(xp, y - 40), P(x + w + 2, y - 40), P(x + w + 2, yPunch), P(xp, yPunch)], 'tool', { stroke: 'edge', w: 1.1, at: P(xp, yPunch) }),
    poly([P(x - 2, y1), P(xd, y1), P(xd, y + h + 2), P(x - 2, y + h + 2)], 'die', { stroke: 'edge', w: 1.1 }),
    box(x - 2, y0 - 14, xd - x - 14, 14, 'die2', { stroke: 'edge' }),
    dim(P(xd, y + h - 8), P(xp, y + h - 8), 0.1, ''),
    txt(xp + 8, y + h - 4, `c = ${fmt(a, 3)} T`, 'start'),
    dim(P(x + w - 14, y0 + (separated ? 0 : pen)), P(x + w - 14, y1 + (separated ? 0 : pen)), 0.1, ''),
    ...names,
  );
  return [panel([box(x, y, w, h, 'var(--panel)', { stroke: 'var(--border)' }), clipTo(rect(x + 1, y + 1, w - 2, h - 2), out), txt(x + 7, y + 13, 'Cut edge, true ratio c : T', 'start', 'note')])];
}

function drawShear(p: SheetParams, result: ComputeResult, progress: number): Drawing {
  const D = p.Dblank;
  const c = p.aClear * p.t;
  const kD = 240 / D;
  let k = kD;
  let tPx = p.t * kD;
  let slugW = 240;
  let scale = 'To scale, clearance enlarged';
  if (tPx > 24) {
    k = 24 / p.t;
    tPx = 24;
    slugW = Math.max(60, D * k);
    if (D * k < 60) scale = 'Thickness to scale, diameter enlarged';
  } else if (tPx < 5) {
    tPx = 6;
    scale = `Thickness enlarged ${fmt(tPx / (p.t * kD), 2)}×, clearance enlarged`;
  }
  const clearPx = Math.max(c * k, 3);
  const f = shearFrame(slugW, clearPx, tPx, progress);
  const yBot = f.yTop + tPx;
  const Fmax = outN(result, 'F');
  const land = Math.max(14, tPx * 1.6);
  const dieH = 70;
  const relief = (dieH - land) * Math.tan(3 * DEG);
  const dieL = [P(120, yBot), P(f.dieL, yBot), P(f.dieL, yBot + land), P(f.dieL - relief, yBot + dieH), P(120, yBot + dieH)];
  const stripB = Math.min(f.yTop, f.punchBottom + 6);
  const shoeB = f.punchBottom - 92;
  const pen = f.punchBottom - f.yTop;
  const tl = shearTimeline.at(progress);
  // punch force over its travel s/T (shape qualitative, peak = 0.7 UTS A)
  const sEnd = 0.35 + 1 + 26 / tPx;
  const fs = (s: number) => (s <= 0 ? 0 : s < 0.3 ? 1 - (1 - s / 0.3) ** 2 : s <= 0.35 ? 1 - 0.6 * (s - 0.3) : Math.max(0.04, 0.1 - 0.05 * (s - 0.35)));
  const curve: [number, number][] = [...linspace(0, 0.35, 30).map((s): [number, number] => [s, fs(s) * Fmax]), [0.35, 0.1 * Fmax], ...linspace(0.36, sEnd, 10).map((s): [number, number] => [s, fs(s) * Fmax])];
  const sNow = tl.name === 'approach' ? 0 : tl.name === 'push' ? 0.35 + (pen - 0.35 * tPx) / tPx : pen / tPx;
  const Fnow = tl.name === 'approach' ? 0 : tl.name === 'fracture' ? lerp(0.97, 0.1, tl.u) * Fmax : fs(sNow) * Fmax;
  const g: Shape[] = [
    box(110, yBot + dieH, 500, 26, 'steel', { stroke: 'edge' }),
    poly(dieL, 'die', { stroke: 'edge', w: 1.2 }),
    poly(mirrorX(dieL, cx), 'die', { stroke: 'edge', w: 1.2 }),
    ...(f.sheet ? [poly(f.sheet, 'work', { stroke: 'edge' })] : []),
    ...(f.stock ?? []).map((q) => poly(q, 'work', { stroke: 'edge' })),
    ...(f.slug ? [poly(f.slug, 'work', { stroke: 'edge' })] : []),
    ...f.cracks.map((q) => line(q, 'crack', 1.6)),
    box(124, stripB - 16, f.punchL - 128, 16, 'die2', { stroke: 'edge' }),
    box(f.punchR + 4, stripB - 16, 596 - f.punchR - 4, 16, 'die2', { stroke: 'edge' }),
    ...[160, 560].map((x) => spring(x, shoeB, stripB - 16, 16, 5)),
    box(130, shoeB - 20, 460, 20, 'steel', { stroke: 'edge' }),
    box(cx - 22, shoeB - 220, 44, 200, 'steel', { cyl: 'y', stroke: 'edge' }),
    box(f.punchL, shoeB, slugW, 92, 'tool', { stroke: 'edge', w: 1.2, at: P(f.punchL, f.punchBottom) }),
    axis(P(cx, shoeB - 40), P(cx, yBot + dieH + 34)),
    ...(Fnow > 0 ? [vec(P(cx + 34, shoeB - 70), P(cx + 34, shoeB - 26), 'force', undefined, 2.4)] : []),
    dim(P(f.dieL, yBot + dieH + 26), P(f.dieR, yBot + dieH + 26), -12, `D = ${fmt(D, 4)} mm (die)`),
    lead(P(cx + slugW * 0.35, shoeB + 30), P(cx + 90, shoeB - 40), 'Punch', 'start'),
    lead(P(200, stripB - 8), P(196, stripB - 42), 'Stripper', 'middle'),
    lead(P(150, yBot + 40), P(136, yBot + 114), 'Die', 'start'),
    lead(P(580, f.yTop + tPx / 2), P(586, f.yTop - 32), 'Strip', 'middle'),
  ];
  if (f.slug) g.push(lead(P(cx + slugW * 0.3, Math.max(...f.slug.map((q) => q.y)) - 2), P(cx + slugW * 0.3 + 70, yBot + dieH - 6), 'Blank', 'start'));
  const Fmm = fmtScaled(scaleForce(Fmax));
  return {
    H: 388,
    shapes: [
      clipTo(rect(0, 0, 498, 388), [place(g, -110, 62)]),
      ...scaleBar(94, 24, k, 70),
      ...cutDetail(PX, 12, PW, 140, p.aClear, progress),
      ...chart(PX, 160, PW, 116, 'Punch force against travel', { xMax: sEnd, yMax: Fmax * 1.12, curves: [{ pts: curve }], now: [Math.min(sNow, sEnd), Fnow], area: true, nowText: `F = ${fmtScaled(scaleForce(Fnow), 3)}`, x0Text: 'qualitative shape', xText: 'travel / T', h: [{ y: Fmax, text: `F_max = 0.7·UTS·A = ${Fmm}`, left: true, below: false }] }),
      ...rows(PX, 284, PW, 92, 'Tool sizes, c per side', [
        ['blanking: die = D', `${fmt(D, 4)} mm`],
        ['blanking: punch = D − 2c', `${fmt(D - 2 * c, 4)} mm`],
        ['punching: punch = D', `${fmt(D, 4)} mm`],
        ['punching: die = D + 2c', `${fmt(D + 2 * c, 4)} mm`],
      ], 15),
    ],
    view: 'Section through a blanking die',
    scale,
    phase: tl.name,
    stages: stagesOf(shearTimeline, { approach: 'Clamp', penetrate: 'Plastic shear', fracture: 'Fracture', push: 'Blank pushed through' }),
    hud: [
      ['Clearance c = aT', `${fmt(c, 3)} mm per side`],
      ['Sheared area', `${fmt((p.Lshear > 0 ? p.Lshear : Math.PI * D) * p.t, 4)} mm²`],
      ['Punch force now', fmtScaled(scaleForce(Fnow))],
      ['Penetration at fracture', '≈ 0.35 T (ductile sheet)'],
    ],
  };
}

// ───────────────────────────── straight blade ─────────────────────────────

function drawGuillotine(p: SheetParams, result: ComputeResult, progress: number): Drawing {
  const f = guillotineFrame(p.lambda, p.t, progress);
  const ga = guillotineArea(p);
  const yB = f.yTop + f.tPx;
  const bx0 = f.xL - 40;
  const bx1 = f.xR + 40;
  const xs = linspace(f.xL, f.xR, 140);
  const topOf = (x: number) => Math.max(f.yTop, f.edgeY(x));
  const blade = f.edgeY(bx1) - 30;
  const Fmax = outN(result, 'F');
  // real stroke s (mm) and force F = 0.7 UTS t l(s)
  const tanA = Math.tan(Math.max(p.lambda, 0) * DEG);
  const L = p.Lline;
  const stroke = ga.stroke;
  const yStart = f.yTop - 12;
  const yLow = f.edgeY(f.xL);
  const sNow = clamp(((yLow - f.yTop) / (f.tPx + f.slope * (f.xR - f.xL))) * stroke, 0, stroke);
  const lOf = (s: number) => (tanA > 1e-9 ? clamp(s / tanA, 0, L) - clamp((s - p.t) / tanA, 0, L) : s > 0 && s < p.t ? L : 0);
  const Fof = (s: number) => 0.7 * p.UTS * p.t * lOf(s);
  const ss = tanA > 1e-9 ? linspace(0, stroke, 120) : [0, 1e-6, p.t * 0.999, p.t, stroke];
  const curve = ss.map((s): [number, number] => [s, Fof(s)]);
  const Fnow = yLow > yStart + 1e-6 ? Fof(sNow) : 0;
  const flat = 0.7 * p.UTS * L * p.t;
  const g: Shape[] = [
    box(bx0 - 30, yB, bx1 - bx0 + 60, 30, 'steel', { stroke: 'edge' }),
    box(bx0 - 30, yB, bx1 - bx0 + 60, 9, 'tool2', { stroke: 'edge' }),
    box(f.xL, f.yTop, f.xR - f.xL, f.tPx, 'work', { stroke: 'edge' }),
    poly([...xs.map((x) => P(x, topOf(x))), ...[...xs].reverse().map((x) => P(x, topOf(x) + f.tPx))], 'work', { stroke: 'edge', op: 0.95 }),
    line(xs.filter((x) => f.edgeY(x) > f.yTop + 0.3).map((x) => P(x, topOf(x) + f.tPx)), 'fresh', 1.6),
    poly([P(bx0, f.edgeY(bx0)), P(bx1, f.edgeY(bx1)), P(bx1, blade), P(bx0, blade)], 'steel', { stroke: 'edge', w: 1.2, op: 0.92 }),
    poly([P(bx0, f.edgeY(bx0)), P(bx1, f.edgeY(bx1)), P(bx1, f.edgeY(bx1) - 10), P(bx0, f.edgeY(bx0) - 10)], 'tool', { stroke: 'edge', at: P(bx0, f.edgeY(bx0)) }),
    box(bx0 - 20, blade - 300, bx1 - bx0 + 40, 300, 'frame', { stroke: 'edge' }),
    line([P(bx1, f.edgeY(bx1)), P(bx1 + 26, f.edgeY(bx1))], 'ink', 0.7, { dash: '4 3' }),
  ];
  if (f.contact) g.push(line([P(f.contact[0], f.edgeY(f.contact[0])), P(f.contact[1], f.edgeY(f.contact[1]))], 'crack', 3.4));
  if (f.contact && p.lambda > 0) {
    const xc = (f.contact[0] + f.contact[1]) / 2;
    g.push(lead(P(xc, f.edgeY(xc)), P(Math.min(xc, bx1 - 70), yB + 46), `l = T/tan α = ${fmt(Math.min(ga.l, L), 3)} mm`, 'middle'));
  }
  g.push(
    vec(P(cx + 60, blade - 46), P(cx + 60, blade - 8), 'force', undefined, 2.4),
    lead(P(bx1 - 8, f.edgeY(bx1) - 22), P(bx1 + 24, f.edgeY(bx1) - 32), 'Upper blade', 'start'),
    lead(P(bx1 - 20, yB + 4), P(bx1 + 10, yB + 40), 'Lower blade', 'start'),
    txt(bx1 - 6, f.edgeY(bx1) - 2 - (p.lambda > 3 ? 12 : 16), `α = ${fmt(p.lambda, 3)}°`, 'end'),
  );
  return {
    H: 384,
    shapes: [
      ...chart(12, 10, 240, 116, 'Blade force against stroke', { xMax: stroke, yMax: Math.max(...curve.map((q) => q[1]), 1) * 1.12, curves: [{ pts: curve }], now: [sNow, Fnow], area: true, nowText: `F = ${fmtScaled(scaleForce(Fnow), 3)}`, xText: `stroke ${fmt(stroke, 3)} mm`, x0Text: '0' }),
      ...inset(260, 10, 240, 116, 'Flat against inclined blade', [
        ...bar(272, 44, 216, 1, 'force', 'flat blade, A = L·T', fmtScaled(scaleForce(flat))),
        ...bar(272, 76, 216, Fmax / flat, 'velocity', `α = ${fmt(p.lambda, 3)}°, A = T²/tan α`, fmtScaled(scaleForce(Fmax))),
        txt(272, 112, `stroke: T = ${fmt(p.t, 3)} mm against ${fmt(stroke, 4)} mm`, 'start', 'note'),
      ]),
      ...rows(508, 10, 240, 116, 'Cut now', [
        ['length in contact l', `${fmt(f.contact && p.lambda > 0 ? Math.min(ga.l, L) : f.contact ? L : 0, 4)} mm`],
        ['area sheared A = T·l', `${fmt(f.contact ? ga.A : 0, 4)} mm²`],
        ['length cut so far', `${fmt(clamp(tanA > 1e-9 ? (sNow - p.t) / tanA : sNow >= p.t ? L : 0, 0, L), 4)} of ${fmt(L, 4)} mm`],
        ['F_max = 0.7·UTS·A', fmtScaled(scaleForce(Fmax))],
      ], 18),
      clipTo(rect(0, 132, W, 252), [place(g, 20, 168)]),
    ],
    view: 'Front view of a squaring shear',
    scale: 'Blade angle true, thickness and contact length enlarged',
    phase: f.contact ? 'cutting' : 'blade clear',
    stages: [['Blade descends and cuts along L', 1]],
    hud: [
      ['Blade angle α', `${fmt(p.lambda, 3)}°${p.lambda > 0 ? '' : ', the whole length is cut at once'}`],
      ['Length sheared at once', `l = ${fmt(Number.isFinite(ga.l) ? Math.min(ga.l, L) : L, 4)} mm of L = ${fmt(L, 4)} mm`],
      ['Force now', fmtScaled(scaleForce(Fnow))],
    ],
  };
}

function inset(x: number, y: number, w: number, h: number, title: string, s: Shape[]): Shape[] {
  return [panel([box(x, y, w, h, 'var(--panel)', { stroke: 'var(--border)' }), ...s, txt(x + 7, y + 13, title, 'start', 'note')])];
}

// ───────────────────────────── blank layout ─────────────────────────────

function drawNest(p: SheetParams, result: ComputeResult, progress: number): Drawing {
  const L = nestLayout(p.Dblank, p.sBridge, p.eMargin, p.rows, p.staggered);
  const f = nestFrame(L, progress);
  const k = Math.min(150 / L.W, 130 / L.p, 8);
  const yS = 56;
  const xSt = 540;
  const rB = (p.Dblank / 2) * k;
  const off = (r: number) => (p.staggered && r % 2 === 1 ? (L.p / 2) * k : 0);
  const yRow = (r: number) => yS + (p.eMargin + p.Dblank / 2 + r * L.h) * k;
  const front = xSt - (p.Dblank / 2 + p.sBridge) * k - f.advance * k;
  const xl = Math.max(front, 0); // left end of the strip in the picture
  const holes: Pt[] = [];
  for (let j = 0; j < f.punched; j++) for (let r = 0; r < L.rows; r++) holes.push(P(xSt + off(r) + (j * L.p - f.advance) * k, yRow(r)));
  const ring = (c: Pt, r: number) => Array.from({ length: 40 }, (_, i) => P(c.x + r * Math.cos((i * 2 * Math.PI) / 40), c.y + r * Math.sin((i * 2 * Math.PI) / 40)));
  const Wpx = L.W * k;
  const x1 = 790;
  const cell = rect(xSt - (L.p / 2) * k, yS, L.p * k, Wpx);
  const down = f.punchDown;
  const feeding = progress * NEST_STROKES - Math.floor(progress * NEST_STROKES) > 0.5 && f.punched < NEST_STROKES + 1;
  const plan: Shape[] = [
    poly([P(front, yS), P(x1, yS), P(x1, yS + Wpx), P(front, yS + Wpx)], 'work', { stroke: 'edge', holes: holes.map((c) => ring(c, rB)) }),
    ...holes.map((c) => axis(P(c.x - rB - 4, c.y), P(c.x + rB + 4, c.y))),
    poly(cell, 'none', { stroke: 'accent', w: 1.2, dash: '6 4' }),
    ...Array.from({ length: L.rows }, (_, r) => ({ k: 'circle' as const, c: P(xSt + off(r), yRow(r)), r: rB, fill: 'tool' as const, stroke: 'edge' as const, w: 1, op: 0.15 + 0.75 * down })),
    dim(P(xSt - (L.p / 2) * k, yS), P(xSt + (L.p / 2) * k, yS), 14, `p = ${fmt(L.p, 4)} mm`),
    dim(P(xSt + (L.p / 2) * k + 40, yS), P(xSt + (L.p / 2) * k + 40, yS + Wpx), -14, ''),
    txt(xSt + (L.p / 2) * k + 34, yS + Wpx / 2 + 4, `W = ${fmt(L.W, 4)}`, 'start'),
    lead(P(xSt + (L.p / 2) * k, yS + Wpx * 0.85), P(xSt + (L.p / 2) * k + 22, yS + Wpx + 22), 'unit cell p × W', 'start'),
    vec(P(xl + 90, yS + Wpx + 22), P(xl + 30, yS + Wpx + 22), 'velocity', feeding ? 'feed' : undefined),
  ];
  if (f.punched >= 2) {
    const a = holes[holes.length - L.rows];
    const b = holes[holes.length - 2 * L.rows];
    if (b && a.x - b.x > 20) plan.push(dim(P(b.x + rB, b.y), P(a.x - rB, a.y), 0.1, ''), txt((a.x + b.x) / 2, a.y - 6, `s = ${fmt(p.sBridge, 3)}`, 'middle'));
  }
  plan.push(dim(P(xl + 12, yS), P(xl + 12, yRow(0) - rB), 0.1, ''), txt(xl + 18, yS + 10, `e = ${fmt(p.eMargin, 3)}`, 'start', 'note'));
  // stroke timing: punch down in the first half of each cycle, feed in the second
  const tP = linspace(0, 1, NEST_STROKES * 24 + 1);
  const Fb = outN(result, 'F');
  const used = (L.rows * Math.PI * p.Dblank ** 2) / 4;
  const cellA = L.p * L.W;
  return {
    H: 384,
    shapes: [
      clipTo(rect(0, 26, W, 196), plan),
      txt(12, 18, `Strip moves ${fmt(L.p, 4)} mm to the left after every stroke`, 'start', 'note'),
      ...scaleBar(748, 18, k, 90),
      ...chart(12, 238, 240, 138, 'Press cycle: punch and feed', {
        xMax: 1,
        yMax: 1.25,
        curves: [{ pts: tP.map((q): [number, number] => [q, nestFrame(L, q).punchDown]) }, { pts: tP.map((q): [number, number] => [q, (nestFrame(L, q).advance / L.p - Math.floor(q * NEST_STROKES - 1e-9)) * 0.5]), c: 'accent', dash: '4 2' }],
        now: [progress, down],
        nowText: `stroke ${Math.min(f.punched + (down > 0 ? 0 : 0), NEST_STROKES)} of ${NEST_STROKES}`,
        x0Text: 'solid: punch, dashed: feed',
      }),
      ...chart(260, 238, 240, 138, 'Scrap against number of rows', {
        xMin: 1,
        xMax: 6,
        yMax: Math.max(...[1, 2, 3, 4, 5, 6].map((n) => nestLayout(p.Dblank, p.sBridge, p.eMargin, n, false).scrap)) * 1.15,
        curves: [{ pts: [1, 2, 3, 4, 5, 6].map((n): [number, number] => [n, nestLayout(p.Dblank, p.sBridge, p.eMargin, n, true).scrap]) }, { pts: [1, 2, 3, 4, 5, 6].map((n): [number, number] => [n, nestLayout(p.Dblank, p.sBridge, p.eMargin, n, false).scrap]), c: 'muted', dash: '4 3' }],
        now: [L.rows, L.scrap],
        nowText: `${fmt(L.scrap, 3)} %`,
        x0Text: '1 row',
        xText: '6 rows, dashed: in line',
      }),
      ...inset(508, 238, 240, 138, 'One unit cell', [
        ...bar(520, 274, 216, used / cellA, 'work', `${L.rows} blank${L.rows > 1 ? 's' : ''}, n·πD²/4`, `${fmt(used, 4)} mm²`),
        ...bar(520, 310, 216, 1 - used / cellA, 'shade', 'skeleton (scrap)', `${fmt(cellA - used, 4)} mm²`),
        txt(520, 346, `scrap = ${fmt(L.scrap, 3)} %, utilisation ${fmt(L.utilisation, 3)} %`, 'start'),
        txt(520, 364, `force per stroke ${fmtScaled(scaleForce(Fb))}`, 'start', 'note'),
      ]),
    ],
    view: 'Plan of the strip in a blanking die',
    scale: 'Strip to scale',
    phase: down > 0.02 ? 'punching' : 'feeding',
    stages: Array.from({ length: NEST_STROKES }, (_, i): [string, number] => [`Stroke ${i + 1}`, (i + 1) / NEST_STROKES]),
    hud: [
      ['Pitch (feed per stroke)', `p = D + s = ${fmt(L.p, 4)} mm`],
      ['Strip width', `W = ${fmt(L.W, 4)} mm, ${L.rows} row${L.rows > 1 ? `s, ${p.staggered ? 'staggered 60°' : 'in line'}` : ''}`],
      ['Scrap', `${fmt(L.scrap, 3)} %`],
      ['Blanks per metre', fmt((L.rows * 1000) / L.p, 4)],
    ],
  };
}

// ───────────────────────────── dispatch ─────────────────────────────

export function sheetDrawing(p: SheetParams, values: Values, progress: number, strain: boolean, result: ComputeResult): Drawing {
  const tPx = clamp(5 + Math.sqrt(p.t) * 4.5, 6, 26);
  const Fmax = outN(result, 'F');
  const ctx = { p, progress, Fmax, tPx };
  switch (p.mode) {
    case 'shearing':
      return drawShear(p, result, progress);
    case 'guillotine':
      return drawGuillotine(p, result, progress);
    case 'nesting':
      return drawNest(p, result, progress);
    case 'bending':
      return drawV(ctx);
    case 'u_bending':
      return drawU(ctx);
    case 'wipe_bending':
      return drawWipe(ctx);
    case 'roll_bending':
      return drawRoll(ctx);
    case 'beading':
      return drawBead(ctx);
    case 'ironing':
      return drawIron(p, result, progress, strain);
    case 'stretch_forming':
      return drawStretch(p, result, progress, strain);
    case 'hydroforming':
      return drawHydro(p, result, progress, strain);
    case 'spinning':
      return drawSpin(p, result, progress, strain);
    case 'fld':
      return drawFld(p, values, result, progress);
    default:
      return drawCup(p, result, progress, strain);
  }
}
