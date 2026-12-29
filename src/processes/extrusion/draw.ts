/**
 * Technical drawing of the extrusion variants. Motion and sections come from scene.ts (tested); the material grid in
 * conical dies follows the spherical velocity field, pressures and forces come from the solved pass.
 */
import { strainColor, strainScale } from '../../core/colormap';
import { coneFlow } from '../../core/flowField';
import { fmt, fmtScaled, scaleForce } from '../../core/format';
import { clamp, lerp } from '../../core/numeric';
import { rect, type Fill, type Scene, type Shape } from '../../core/shapes';
import { P, TAU, axis, box, circ, clipTo, flow, inset, labelWidth, lead, line, place, poly, scaleBar, txt, vec } from '../../core/tech';
import { forceAt, type ExtrusionParams, type ExtrusionSolution } from './physics';
import { VIEW, hFrame, hScene, impactFrame, lateralFrame, type HFrame, type HScene } from './scene';

export const W = 760;
const { cy } = VIEW;

export interface ExtrudeDrawOpts {
  strain: boolean;
  /** Full scale of the strain colours. */
  eMax: number;
  work: Fill;
  hot: boolean;
}

export const extrusionScale = (sol: ExtrusionSolution) => strainScale(sol.eps);
const eCol = (o: ExtrudeDrawOpts, e: number): Fill => strainColor(e, o.eMax) as Fill;

// ───────────────────────────── panels ─────────────────────────────

function forcePanel(x: number, y: number, w: number, h: number, sol: ExtrusionSolution, progress: number): Shape[] {
  const gx = x + 14;
  const gy = y + h - 18;
  const gw = w - 28;
  const gh = h - 44;
  const Fm = sol.Fmax * 1.08 || 1;
  const us = Array.from({ length: 61 }, (_, i) => i / 60);
  const pt = (u: number) => P(gx + gw * u, gy - (gh * forceAt(sol, u)) / Fm);
  const done = us.filter((u) => u <= progress);
  return inset(x, y, w, h, 'Ram force over the stroke', [
    poly([P(gx, gy), ...done.map(pt), pt(progress), P(gx + gw * progress, gy)], 'velocity', { op: 0.16 }),
    line(us.map(pt), 'velocity', 1.7),
    line([P(gx, gy - gh), P(gx, gy), P(gx + gw, gy)], 'ink', 1),
    circ(pt(progress), 3.6, 'force'),
    txt(gx + gw, y + 13, `F = ${fmtScaled(scaleForce(forceAt(sol, progress)))}`, 'end'),
    txt(gx + gw, gy + 12, `${fmt(sol.stroke, 3)} mm`, 'end', 'note'),
  ]);
}

function pressurePanel(x: number, y: number, w: number, h: number, p: ExtrusionParams, sol: ExtrusionSolution, progress: number): Shape[] {
  const left = sol.cRate * (sol.L0 - clamp(progress, 0, 1) * sol.stroke);
  const parts: [string, number, Fill][] = p.temp === 'hot' ? [['K_e·ln R', sol.p, 'heat']] : [['ideal Ȳ·ln R', sol.pIdeal, 'velocity'], ['die friction + redundant', Math.max(0, sol.p - sol.pIdeal), 'heat']];
  if (sol.useContainer) parts.push(['container friction', left, 'glue']);
  const total = parts.reduce((s, q) => s + q[1], 0) || 1;
  const k = (w - 24) / Math.max(sol.pMax, total);
  const out: Shape[] = [];
  let cx = x + 12;
  parts.forEach(([name, v, c], i) => {
    out.push(box(cx, y + 28, Math.max(0.5, v * k), 18, c, { stroke: 'edge', w: 0.8, op: 0.85 }));
    cx += v * k;
    out.push(box(x + 12, y + 56 + i * 16, 9, 9, c, { stroke: 'edge', w: 0.6, op: 0.85 }), txt(x + 27, y + 64.5 + i * 16, name, 'start', 'note'), txt(x + w - 12, y + 64.5 + i * 16, `${fmt(v, 3)} MPa`, 'end'));
  });
  out.push(line([P(x + 12 + sol.pMax * k, y + 24), P(x + 12 + sol.pMax * k, y + 50)], 'force', 1.4));
  return inset(x, y, w, h, `Ram pressure p = ${fmt(total, 3)} MPa (max ${fmt(sol.pMax, 3)})`, out);
}

/** Face of the die: openings to scale inside the container bore. */
function diePanel(x: number, y: number, w: number, h: number, p: ExtrusionParams, sol: ExtrusionSolution, o: ExtrudeDrawOpts): Shape[] {
  const R = Math.min(h / 2 - 20, 46);
  const c = P(x + R + 18, y + h / 2 + 7);
  const k = R / (p.D0 / 2);
  const out: Shape[] = [circ(c, R + 7, 'die', { stroke: 'edge' }), circ(c, R, 'tool', { stroke: 'edge' })];
  const fill: Fill = o.strain ? eCol(o, sol.eps) : o.work === 'hot' ? '#d9773a' : o.work;
  if (p.type === 'tube') out.push(circ(c, (p.Df / 2) * k, fill, { stroke: 'edge' }), circ(c, (p.Dm / 2) * k, 'steel', { stroke: 'edge' }));
  else if (p.type === 'impact') out.push(circ(c, R, fill, { stroke: 'edge' }), circ(c, (p.Dp / 2) * k, 'steel', { stroke: 'edge' }));
  else {
    const n = p.holes;
    const ring = n === 1 ? 0 : R * 0.56;
    for (let i = 0; i < Math.min(n, 24); i++) {
      const a = (i * TAU) / n - Math.PI / 2;
      const q = P(c.x + ring * Math.cos(a), c.y + ring * Math.sin(a));
      const hw = (p.sa / 2) * k;
      const hh = ((p.shape === 'rect' ? p.sb : p.sa) / 2) * k;
      if (p.shape === 'square' || p.shape === 'rect') out.push(box(q.x - hh, q.y - hw, 2 * hh, 2 * hw, fill, { stroke: 'edge' }));
      else out.push(circ(q, Math.max(1.2, (p.shape === 'round' ? p.Df / 2 : Math.sqrt(sol.AfSingle / Math.PI)) * k), fill, { stroke: 'edge' }));
    }
  }
  out.push(axis(P(c.x - R - 12, c.y), P(c.x + R + 12, c.y)), axis(P(c.x, c.y - R - 12), P(c.x, c.y + R + 12)));
  const tx = c.x + R + 22;
  out.push(txt(tx, y + 42, `A₀ = ${fmt(sol.A0, 4)} mm²`, 'start'), txt(tx, y + 58, `A_f = ${fmt(sol.Af, 4)} mm²`, 'start'), txt(tx, y + 78, `R = ${fmt(sol.R, 3)}`, 'start', 'title'), txt(tx, y + 94, `ε = ln R = ${fmt(sol.eps, 3)}`, 'start'));
  return inset(x, y, w, h, 'Die face, areas to scale', out);
}

// ───────────────────────────── horizontal presses ─────────────────────────────

function horizontal(p: ExtrusionParams, sol: ExtrusionSolution, sc: HScene, f: HFrame, o: ExtrudeDrawOpts, progress: number): Shape[] {
  const sh = f.dieShift;
  const xs = sc.xDieStart + sh;
  const xe = sc.xDieEnd + sh;
  const m = sc.halfMandrel;
  const port = sc.ports[0].half;
  const hydro = sc.type === 'hydrostatic';
  const xNose = hydro ? sc.xSeal : xs;
  const rNose = hydro ? sc.halfH0 : sc.halfC;
  const wall = 20;
  const outer = sc.halfC + wall;
  const xCL = sc.type === 'indirect' ? sc.xBillet0 - 20 : sc.xBillet0 - 58;
  const X1 = 742;
  const g: Shape[] = [axis(P(4, cy), P(X1, cy))];
  // container in section
  if (sc.type === 'indirect') {
    // closed container: one body with its end plate
    const xr = sc.xDieStart + 40;
    const xi = xCL + 20;
    g.push(poly([P(xCL, cy - outer), P(xr, cy - outer), P(xr, cy - sc.halfC), P(xi, cy - sc.halfC), P(xi, cy + sc.halfC), P(xr, cy + sc.halfC), P(xr, cy + outer), P(xCL, cy + outer)], 'die', { stroke: 'edge', w: 1.1 }));
  } else g.push(box(xCL, cy - outer, sc.xDieStart - xCL, wall, 'die', { stroke: 'edge', w: 1.1 }), box(xCL, cy + sc.halfC, sc.xDieStart - xCL, wall, 'die2', { stroke: 'edge', w: 1.1 }));
  if (hydro) g.push(poly([P(f.ramFace, cy - sc.halfC), P(sc.xDieStart, cy - sc.halfC), P(sc.xSeal, cy - sc.halfH0), P(sc.xSeal, cy + sc.halfH0), P(sc.xDieStart, cy + sc.halfC), P(f.ramFace, cy + sc.halfC)], 'fluid', { stroke: 'edge', w: 0.7 }));

  // strain along the die: ε(x) = ln(A0 / A(x))
  const a0 = sc.halfH0 ** 2 - m * m;
  const stops = Array.from({ length: 9 }, (_, i): [number, string] => {
    const t = i / 8;
    const r = rNose + (port - rNose) * t;
    return [t, strainColor(sc.flatDie ? sol.eps * t : Math.min(sol.eps, Math.max(0, Math.log(a0 / (r * r - m * m)))), o.eMax)];
  });
  const zone: Fill = o.strain ? { g: 'lin', a: P(xNose, 0), b: P(xe, 0), stops } : o.work;
  const inFill: Fill = o.strain ? eCol(o, 0) : o.work;
  const outFill: Fill = o.strain ? eCol(o, sol.eps) : o.work;
  const st = { stroke: 'edge' as const, w: 1 };
  const xF = Math.min(f.front, X1 + 60);

  if (sc.type === 'tube') {
    for (const s of [-1, 1]) {
      const y = (r: number) => cy + s * r;
      g.push(poly([P(f.billetL, y(sc.halfH0)), P(xs, y(sc.halfH0)), P(xs, y(m)), P(f.billetL, y(m))], inFill), poly([P(xs, y(sc.halfH0)), P(xe, y(port)), P(xe, y(m)), P(xs, y(m))], zone), poly([P(xe, y(port)), P(xF, y(port)), P(xF, y(m)), P(xe, y(m))], outFill));
      g.push(poly([P(f.billetL, y(sc.halfH0)), P(xs, y(sc.halfH0)), P(xe, y(port)), P(xF, y(port)), P(xF, y(m)), P(f.billetL, y(m))], 'none', st));
      const r = (x: number) => (x <= xs ? sc.halfH0 : x >= xe ? port : lerp(sc.halfH0, port, (x - xs) / (xe - xs)));
      for (const x of [...f.markersBillet, ...f.markersProduct].filter((q) => q > f.billetL + 1 && q < xF - 1)) g.push(line([P(x, y(m + 0.6)), P(x, y(r(x) - 0.6))], 'shade', 0.9, { op: 0.6 }));
    }
  } else if (sc.flatDie) {
    g.push(box(f.billetL, cy - sc.halfH0, Math.max(0, f.billetR - f.billetL), 2 * sc.halfH0, inFill, st));
    for (const x of f.markersBillet.filter((q) => q > f.billetL + 1 && q < f.billetR - 1)) g.push(line([P(x, cy - sc.halfH0 + 1), P(x, cy + sc.halfH0 - 1)], 'shade', 0.9, { op: 0.6 }));
    for (const q of sc.ports) {
      g.push(box(xs, cy + q.dy - q.half, Math.max(0, xF - xs), 2 * q.half, outFill, st));
      for (const x of f.markersProduct.filter((v) => v < xF - 1)) g.push(line([P(x, cy + q.dy - q.half + 0.6), P(x, cy + q.dy + q.half - 0.6)], 'shade', 0.9, { op: 0.6 }));
    }
  } else {
    const outline = [P(f.billetL, cy - sc.halfH0), P(xNose, cy - rNose), P(xe, cy - port), P(xF, cy - port), P(xF, cy + port), P(xe, cy + port), P(xNose, cy + rNose), P(f.billetL, cy + sc.halfH0)];
    g.push(poly([P(f.billetL, cy - sc.halfH0), P(xNose, cy - rNose), P(xNose, cy + rNose), P(f.billetL, cy + sc.halfH0)], inFill), poly([P(xNose, cy - rNose), P(xe, cy - port), P(xe, cy + port), P(xNose, cy + rNose)], zone), box(xe, cy - port, Math.max(0, xF - xe), 2 * port, outFill));
    // transverse and longitudinal material lines (spherical velocity field)
    const fl = coneFlow(sc.xDieEnd, sc.halfH0, port, sc.xDieEnd - (hydro ? sc.xSeal : sc.xDieStart));
    const grid: Shape[] = [];
    const S0 = 18;
    for (let k = -1; k < 60; k++) {
      const X0 = sc.xBillet0 + k * S0;
      const X = X0 + f.stroke;
      const l = fl.line(X, cy).map((q) => P(q.x + sh, q.y));
      if (Math.max(...l.map((q) => q.x)) < f.billetL - 2) continue;
      if (Math.min(...l.map((q) => q.x)) > xF + 4) break;
      grid.push(line(l, 'shade', 0.9, { op: 0.65 }));
    }
    for (const s of [-0.75, -0.5, -0.25, 0.25, 0.5, 0.75]) grid.push(line([P(f.billetL, cy + s * sc.halfH0), P(xNose, cy + s * rNose), P(xe, cy + s * port), P(xF, cy + s * port)], 'shade', 0.7, { op: 0.5 }));
    g.push(clipTo(outline, grid), poly(outline, 'none', st));
  }

  // die in section
  if (sc.flatDie) {
    const edges = [-outer, ...sc.ports.flatMap((q) => [q.dy - q.half, q.dy + q.half]), outer];
    for (let i = 0; i < edges.length; i += 2) g.push(box(xs, cy + edges[i], xe + 18 - xs, edges[i + 1] - edges[i], i % 4 === 0 ? 'tool' : 'tool2', { stroke: 'edge', w: 1.1 }));
  } else {
    const rO = sc.type === 'indirect' ? sc.halfC - 1 : outer;
    for (const s of [-1, 1]) g.push(poly([P(xs, cy + s * Math.min(sc.halfC, rO)), P(xs, cy + s * rO), P(xe + 18, cy + s * rO), P(xe + 18, cy + s * (port + 5)), P(xe + 6, cy + s * port), P(xe, cy + s * port)], s < 0 ? 'tool' : 'tool2', { stroke: 'edge', w: 1.2 }));
    if (sc.type === 'direct' && p.alpha >= 60) {
      // dead-metal zone in front of a flat-faced die
      const d = Math.min(sc.halfC - port, 26);
      for (const s of [-1, 1]) g.push(poly([P(xs - d, cy + s * sc.halfC), P(xe, cy + s * sc.halfC), P(xe, cy + s * (port + 1))], 'shade', { op: 0.55, stroke: 'edge', w: 0.7 }));
      g.push(lead(P(xs - 4, cy + sc.halfC - 5), P(xs - 40, cy + outer + 26), 'Dead-metal zone', 'middle'));
    }
  }

  // rams
  if (sc.type === 'indirect') {
    const inner = Math.max(...sc.ports.map((q) => Math.abs(q.dy) + q.half)) + 5;
    for (const s of [-1, 1]) g.push(box(xe + 18, s < 0 ? cy - sc.halfC + 2 : cy + inner, 700, Math.max(5, sc.halfC - 2 - inner), s < 0 ? 'die' : 'die2', { stroke: 'edge' }));
    g.push(vec(P(X1 - 10, cy - sc.halfC - 16), P(X1 - 60, cy - sc.halfC - 16), 'force', undefined, 2.4));
  } else if (sc.type === 'tube') {
    for (const s of [-1, 1]) g.push(box(f.ramFace - 14, s < 0 ? cy - sc.halfH0 + 1 : cy + m + 0.5, 14, sc.halfH0 - m - 1.5, 'tool', { stroke: 'edge' }), box(f.ramFace - 714, s < 0 ? cy - sc.halfH0 * 0.7 : cy + m + 1, 700, Math.max(4, sc.halfH0 * 0.7 - m - 1), s < 0 ? 'die' : 'die2', { stroke: 'edge' }));
    g.push(box(-20, cy - m, sc.xDieEnd + 22 + 20, 2 * m, 'steel', { cyl: 'x', stroke: 'edge' }));
  } else {
    g.push(box(f.ramFace - 14, cy - sc.halfC + 0.7, 14, 2 * sc.halfC - 1.4, 'tool', { stroke: 'edge' }), box(f.ramFace - 714, cy - sc.halfC * 0.72, 700, sc.halfC * 1.44, 'steel', { cyl: 'x', stroke: 'edge' }));
    if (hydro) for (const s of [-1, 1]) g.push(circ(P(f.ramFace - 7, cy + s * (sc.halfC - 4)), 3.4, 'rubber', { stroke: 'edge', w: 0.8 }));
  }
  if (sc.type !== 'indirect') g.push(vec(P(16, cy), P(66, cy), 'force', undefined, 2.6));
  // stresses on the billet surface
  if (sol.useContainer && f.billetR - f.billetL > 30) for (const s of [-1, 1]) for (let x = f.billetR - 14; x > f.billetL + 26; x -= 34) g.push(vec(P(x, cy + s * (sc.halfC - 4)), P(x - 20, cy + s * (sc.halfC - 4)), 'force', undefined, 1.2));
  if (hydro) for (const s of [-1, 1]) for (const t of [0.2, 0.45, 0.7]) { const x = lerp(f.billetL, sc.xSeal, t); g.push(vec(P(x, cy + s * (sc.halfC + 10)), P(x, cy + s * (sc.halfH0 + 1)), 'velocity', undefined, 1.2)); }
  // dimensions, speeds
  const xv = Math.min(xF, X1) - 12;
  const yv = cy + (sc.type === 'indirect' ? sc.halfC : port) + 18;
  const vText = `${sc.type === 'indirect' ? `${fmt(sol.R - 1, 3)}` : fmt(sol.R, 3)} × ram speed`;
  const clear = sc.type === 'indirect' ? sc.xDieStart + 40 : xe + 18; // end of the container or face of the die
  // the text stands behind the arrow, or below it as long as the product is short
  if (xv - 50 > clear + 4) g.push(vec(P(xv - 50, yv), P(xv, yv), 'velocity'), xv - 56 - labelWidth(vText) > clear + 4 ? txt(xv - 56, yv + 4, vText, 'end') : txt(xv - 50, yv + 17, vText, 'start'));
  if (progress > 0.001 && !sc.flatDie && sc.type === 'direct') g.push(lead(P((xNose + xe) / 2, cy - (rNose + port) / 2 - 12), P(xe + 64, cy - outer + 6), `Conical die, 2α = ${fmt(2 * p.alpha, 3)}°`, 'start'));
  return g;
}

// ───────────────────────────── all variants ─────────────────────────────

export function extrusionDrawing(p: ExtrusionParams, sol: ExtrusionSolution, progress: number, o: ExtrudeDrawOpts): Scene & { H: number; scale: string } {
  const hud: [string, string][] = [
    ['Extrusion ratio R', fmt(sol.R, 3)],
    ['Product length', `${fmt(sol.lf * progress, 3)} of ${fmt(sol.lf, 4)} mm`],
    ['Exit speed', `${fmt(sol.vExit, 4)} mm/s (ram ${fmt(p.v, 3)} mm/s)`],
    ['Ram force now', fmtScaled(scaleForce(forceAt(sol, progress)))],
  ];
  const stages: [string, number][] = [
    ['Start', 0.04],
    [p.butt > 0 ? `Steady extrusion, butt ${fmt(p.butt, 3)} mm left` : 'Steady extrusion', 1],
  ];
  if (p.type === 'impact') {
    const f = impactFrame(p, sol, progress);
    const cx = f.cx;
    const top = f.yCavBot - f.slugH - 10;
    const dieIn = [P(cx - f.cavHalf, top), P(cx - f.cavHalf, f.yCavBot), P(cx + f.cavHalf, f.yCavBot), P(cx + f.cavHalf, top)];
    const g: Shape[] = [
      poly([P(cx - f.cavHalf - 54, top), ...dieIn, P(cx + f.cavHalf + 54, top), P(cx + f.cavHalf + 54, 290), P(cx - f.cavHalf - 54, 290)], 'die', { stroke: 'edge', w: 1.2 }),
      box(cx - f.cavHalf * 0.4, f.yCavBot, f.cavHalf * 0.8, 70, 'brass', { stroke: 'edge' }),
      box(cx - f.cavHalf, f.yPunchTip, 2 * f.cavHalf, Math.max(0, f.baseH), o.strain ? eCol(o, sol.eps * 0.35) : o.work, { stroke: 'edge' }),
    ];
    if (f.travel > 0.05) for (const s of [-1, 1]) g.push(box(s < 0 ? cx - f.cavHalf : cx + f.punchHalf, f.yWallTop, f.wall, f.yPunchTip - f.yWallTop, o.strain ? eCol(o, sol.eps) : o.work, { stroke: 'edge' }));
    // flow: outwards under the punch, then up the wall
    if (f.baseH > 5 && progress > 0.02) for (const s of [-1, 1]) g.push(...flow([P(cx + s * 4, f.yPunchTip + f.baseH * 0.45), P(cx + s * (f.cavHalf - f.wall * 0.6), f.yPunchTip + f.baseH * 0.4), P(cx + s * (f.cavHalf - f.wall / 2), f.yPunchTip - 4), P(cx + s * (f.cavHalf - f.wall / 2), Math.max(f.yWallTop, -60))], f.travel * f.R, { stroke: 'ink', gap: 16, len: 6, w: 1.1, op: 0.6 }));
    g.push(
      poly([P(cx - f.punchHalf, f.yPunchTip - 24), P(cx + f.punchHalf, f.yPunchTip - 24), P(cx + f.punchHalf, f.yPunchTip - 2), P(cx + f.punchHalf - 3, f.yPunchTip), P(cx - f.punchHalf + 3, f.yPunchTip), P(cx - f.punchHalf, f.yPunchTip - 2)], 'tool', { stroke: 'edge', w: 1.1 }),
      box(cx - f.punchHalf * 0.72, f.yPunchTip - 424, f.punchHalf * 1.44, 400, 'steel', { cyl: 'y', stroke: 'edge' }),
      axis(P(cx, -100), P(cx, 300)),
      vec(P(cx, -56), P(cx, -12), 'force', undefined, 2.4),
      ...(progress > 0.05 ? [vec(P(cx - f.cavHalf - 16, top - 30), P(cx - f.cavHalf - 16, top - 30 - 40), 'velocity'), txt(cx - f.cavHalf - 24, top - 46, `${fmt(f.R, 3)} × punch travel`, 'end')] : []),
    );
    return {
      H: 388,
      shapes: [clipTo(rect(0, 0, 488, 388), [place(g, -84, 96)]), ...scaleBar(110, 372, f.k, 70), ...forcePanel(500, 12, 248, 112, sol, progress), ...pressurePanel(500, 134, 248, 112, p, sol, progress), ...diePanel(500, 256, 248, 120, p, sol, o)],
      view: 'Axial section, impact (backward) extrusion',
      scale: 'To scale',
      phase: progress < 1 ? 'can wall grows around the punch' : 'stroke complete',
      hud: [...hud.slice(0, 1), ['Wall height', `${fmt((f.R * f.travel) / f.k, 4)} mm`], ['Wall thickness', `${fmt((p.D0 - p.Dp) / 2, 3)} mm = (D₀ − D_p)/2`], hud[3]],
      stages,
    };
  }
  if (p.type === 'lateral') {
    const f = lateralFrame(p, sol, progress);
    const { cx, halfH0, yBot } = f;
    const xL = cx - halfH0;
    const xR = cx + halfH0;
    const topPort = Math.min(...f.ports.map((q) => yBot + q.dy - q.half));
    const y0 = f.yTop0 - 14;
    const g: Shape[] = [
      box(xL - 26, y0, 26, yBot - y0 + 28, 'die', { stroke: 'edge', w: 1.1 }),
      box(xL, yBot, f.xFace - xL + 30, 28, 'die2', { stroke: 'edge', w: 1.1 }),
      box(xR, y0, f.xFace - xR, Math.max(6, topPort - y0), 'tool2', { stroke: 'edge', w: 1.1 }),
      ...f.ports.slice(1).map((q) => box(xR, yBot + q.dy + q.half, f.xFace - xR, 4, 'tool', { stroke: 'edge' })),
      box(xL, f.yBilletTop, 2 * halfH0, Math.max(0, yBot - f.yBilletTop), o.strain ? eCol(o, 0) : o.work, { stroke: 'edge' }),
      // stagnant corner, as far as the billet reaches
      ...(yBot - f.yBilletTop > 0.5 ? [clipTo(rect(xL, f.yBilletTop, 2 * halfH0, yBot - f.yBilletTop), [poly([P(xL, yBot), P(xL, yBot - halfH0 * 0.9), P(xL + halfH0 * 0.9, yBot)], 'shade', { op: 0.45 })])] : []),
      ...f.markersBillet.filter((y) => y > f.yBilletTop + 1 && y < topPort - 4).map((y) => line([P(xL + 1, y), P(xR - 1, y)], 'shade', 0.9, { op: 0.6 })),
      ...f.ports.flatMap((q) => [
        box(xR, yBot + q.dy - q.half, Math.max(0, Math.min(760, f.front) - xR), 2 * q.half, o.strain ? eCol(o, sol.eps) : o.work, { stroke: 'edge' }),
        ...f.markersProduct.filter((x) => x < f.front - 1).map((x) => line([P(x, yBot + q.dy - q.half + 0.6), P(x, yBot + q.dy + q.half - 0.6)], 'shade', 0.9, { op: 0.6 })),
      ]),
      ...[-0.6, -0.1, 0.4].map((u) => line([P(cx + u * halfH0, f.yBilletTop + 2), P(cx + u * halfH0, topPort - 14 + (1 - u) * 12), P(xR, yBot + f.ports[0].dy + u * f.ports[0].half * 0.8), P(f.xFace, yBot + f.ports[0].dy + u * f.ports[0].half * 0.8)], 'shade', 0.8, { op: 0.6 })),
      box(xL + 0.7, f.yBilletTop - 14, 2 * halfH0 - 1.4, 14, 'tool', { stroke: 'edge' }),
      box(cx - halfH0 * 0.7, f.yBilletTop - 14 - f.ramLen - 60, halfH0 * 1.4, f.ramLen + 60, 'steel', { cyl: 'y', stroke: 'edge' }),
      axis(P(cx, -50), P(cx, yBot + 36)),
      vec(P(cx, f.yBilletTop - f.ramLen - 62), P(cx, f.yBilletTop - f.ramLen - 20), 'force', undefined, 2.4),
      vec(P(f.xFace + 60, topPort - 14), P(f.xFace + 110, topPort - 14), 'velocity'),
      txt(f.xFace + 116, topPort - 10, `${fmt(f.R, 3)} × ram speed`, 'start'),
    ];
    return {
      H: 376,
      shapes: [place(g, 24, 80), ...forcePanel(292, 12, 224, 112, sol, progress), ...pressurePanel(524, 12, 224, 112, p, sol, progress), ...diePanel(524, 132, 224, 112, p, sol, o)],
      view: 'Axial section, lateral extrusion',
      scale: f.schematic ? 'Small orifices enlarged' : 'Sections to scale',
      phase: 'metal turns 90° into the side die',
      hud: [...hud.slice(0, 1), ['Extra work', 'redundant shear of the 90° turn raises p'], ...hud.slice(2)],
      stages,
    };
  }
  const sc = hScene(p, sol);
  const f = hFrame(sc, progress);
  const names: Record<string, string> = { direct: 'Direct (forward) extrusion', indirect: 'Indirect (backward) extrusion', hydrostatic: 'Hydrostatic extrusion', tube: 'Tube extrusion over a mandrel' };
  const extra: [string, string] =
    sc.type === 'indirect' ? ['No container friction', 'billet is at rest in the container, the die moves'] : sc.type === 'hydrostatic' ? ['Fluid pressure', `${fmt(sol.pMax, 3)} MPa all around: no billet–container friction`] : sc.type === 'tube' ? ['Bore', `set by the mandrel, Ø${fmt(p.Dm, 3)} mm`] : hud[1];
  return {
    H: 356,
    shapes: [...forcePanel(12, 10, 240, 116, sol, progress), ...pressurePanel(260, 10, 240, 116, p, sol, progress), ...diePanel(508, 10, 240, 116, p, sol, o), clipTo(rect(0, 126, W, 230), [place(horizontal(p, sol, sc, f, o, progress), 10, 106)]), ...scaleBar(740, 344, sc.k, 80)],
    view: `Axial section, ${names[sc.type].toLowerCase()}`,
    scale: sc.schematic ? 'Small features enlarged' : sc.portsShown < p.holes ? `Diameters to scale, ${sc.portsShown} of ${p.holes} openings in the section` : 'Diameters to scale',
    phase: progress < 0.04 ? 'upsetting and breakthrough' : 'steady extrusion',
    hud: [hud[0], extra, hud[2], hud[3]],
    stages,
  };
}
