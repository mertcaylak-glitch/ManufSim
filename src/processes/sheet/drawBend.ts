/** Bending variants: V-die, U-die, wiping die, three-roll and bead forming. Motion comes from scene.ts (tested). */
import { arcPts, type Pt } from '../../core/geometry2d';
import { fmt, fmtScaled, scaleForce } from '../../core/format';
import { DEG, clamp, lerp, linspace } from '../../core/numeric';
import { mirrorX, rect, type Scene, type Shape } from '../../core/shapes';
import { P, axis, box, circ, clipTo, dim, lead, line, place, poly, roll, rotArrow, scaleBar, sheetBody, spring, txt, vec } from '../../core/tech';
import { bendAngle, springback, type SheetParams } from './model';
import { PW, PX, bendZone, chart, crossMarks, forceDown, overlay, rows, symBend, type Drawing } from './panels';
import { uPunchH, uTools, vTools, wipeScale, wipeTools } from './tools';
import { VIEW, beadFrame, beadScene, beadTimeline, bendTimeline, rollBendFrame, rollBendTimeline, uFrame, uScene, uTimeline, vTheta, vbendFrame, vbendScene, wipeFrame } from './scene';

const { cx } = VIEW;
const H = 388;

export interface BendCtx {
  p: SheetParams;
  progress: number;
  /** Solved maximum force (N). */
  Fmax: number;
  tPx: number;
}

const stagesOf = (tl: { phases: readonly { name: string; end: number }[] }, names: Record<string, string>): Scene['stages'] => tl.phases.map((q) => [names[q.name] ?? q.name, q.end]);

/**
 * Punch force over the working stroke from the moment balance of the bend, F ∝ M_p·cos²θ/(a − ρ·sin θ)
 * (constant plastic moment, no friction, short elastic rise), scaled so that its maximum is the solved F_max.
 */
function forceCurve(theta: (u: number) => number, a: number, rho: number, Fmax: number) {
  const raw = (u: number) => {
    const th = theta(u);
    if (th >= 90 * DEG - 1e-6) return 0;
    return ((1 - Math.exp(-u / 0.045)) * Math.cos(th) ** 2) / Math.max(1e-6, a - rho * Math.sin(th));
  };
  const us = linspace(0, 1, 49);
  const peak = Math.max(...us.map(raw), 1e-12);
  return { at: (u: number) => (raw(u) / peak) * Fmax, pts: us.map((u): [number, number] => [u, (raw(u) / peak) * Fmax]) };
}

const springText = (sb: ReturnType<typeof springback>) => (Number.isFinite(sb.Rf) ? `${fmt(sb.Rf, 4)} mm` : '∞');

/** Loaded and released section of a single bend, both legs turned symmetrically. */
function vOverlay(x: number, y: number, w: number, h: number, p: SheetParams, alpha: number, sb: ReturnType<typeof springback>, e: number, wing: number): Shape[] {
  const rho = p.Ri + p.t / 2;
  const a1 = (alpha / 2) * DEG;
  const a2 = Math.max(0.5 * DEG, (lerp(alpha, Math.max(0, sb.alphaFinal), e) / 2) * DEG);
  const rho2 = (rho * a1) / a2;
  return overlay(x, y, w, h, 'Springback, true angles', symBend(rho, a1, wing), symBend(rho2, a2, wing), p.t, [`under load (dashed): α = ${fmt(alpha, 3)}°, R = ${fmt(p.Ri, 3)} mm`, `released: α_f = ${fmt(sb.alphaFinal, 4)}°, R_f = ${springText(sb)}`]);
}

/** `formed`: why the bending force is gone while the punch still moves (it is not exactly zero: friction remains). */
const bendHud = (p: SheetParams, sb: ReturnType<typeof springback>, F: number, formed?: string): [string, string][] => [
  ['Springback', `Δα = ${fmt(sb.dAlpha, 3)}°, K_s = ${fmt(sb.Ks, 3)}`],
  ['Radius', `${fmt(p.Ri, 3)} mm → ${springText(sb)}`],
  ['Punch force now', F > 0 ? fmtScaled(scaleForce(F)) : formed ? `≈ 0, ${formed}` : '0'],
];

// ───────────────────────────── V-die ─────────────────────────────

export function drawV({ p, progress, Fmax, tPx }: BendCtx): Drawing {
  const sb = springback(p);
  const dA = Number.isFinite(sb.dAlpha) ? clamp(sb.dAlpha, 0, p.alphaBend) : p.alphaBend;
  const sc = vbendScene(p.alphaBend, dA, p.Wdie, p.Ri, p.t, tPx);
  const f = vbendFrame(sc, progress);
  const t = sc.tPx;
  const u = bendTimeline.u(progress, 'bend');
  const e = Math.min(1, bendTimeline.e(progress, 'unload') * 3);
  const fc = forceCurve((q) => vTheta(sc, q), sc.halfSpan, sc.rs + t / 2 + sc.Rc, Fmax);
  const F = f.phase === 'bend' ? fc.at(u) : f.phase === 'unload' ? fc.at(1) * (1 - e) : 0;
  const { halfSpan: hs, yDie } = sc;
  const { die, punch, yB, yTop, half, B } = vTools(sc, f);
  const N = f.nose;
  const bend = arcPts(f.centre.x, f.centre.y, f.rho + (p.kba - 0.5) * t, Math.PI / 2 + f.theta, Math.PI / 2 - f.theta, 24);
  const naD = (p.kba - 0.5) * t;
  const d = P(Math.cos(f.theta), Math.sin(f.theta));
  const nl = P(-Math.sin(f.theta) * naD, Math.cos(f.theta) * naD);
  const end = f.sheet[f.sheet.length - 1];
  const start = f.sheet[0];
  // right shoulder contact: reference for the wing angle
  const sh = P(cx + hs, yDie);
  const dy = 74;
  const g: Shape[] = [
    box(cx - half - 16, yB, 2 * half + 32, 400, 'steel', { stroke: 'edge' }),
    poly(die, 'die', { stroke: 'edge', w: 1.2 }),
    sheetBody(f.sheet, t, 'work'),
    ...crossMarks(f.sheet, t, Math.max(9, t * 0.8)),
    line([P(start.x - nl.x, start.y + nl.y), ...bend, P(end.x + nl.x, end.y + nl.y)], 'force', 1.1, { dash: '8 3 2 3' }),
    box(cx - 15, yTop - 400, 30, 402, 'steel', { cyl: 'y', stroke: 'edge' }),
    box(cx - Math.max(B, 30), yTop - 12, 2 * Math.max(B, 30), 14, 'steel', { stroke: 'edge' }),
    poly(punch, 'tool', { stroke: 'edge', w: 1.2, at: P(N.x, N.y) }),
    axis(P(cx, -80), P(cx, yB + 14)),
    ...forceDown(cx + Math.max(B, 30) + 18, yTop - 52, F / (Fmax || 1)),
    dim(P(cx - hs, yB), P(cx + hs, yB), -15, `W = ${fmt(p.Wdie, 4)} mm`),
  ];
  if (f.theta > 3 * DEG) {
    const L = 46;
    g.push(
      line([P(sh.x + 4, sh.y - t * 0.5), P(sh.x + L + 46, sh.y - t * 0.5)], 'ink', 0.7, { dash: '4 3', op: 0.8 }),
      line(arcPts(sh.x, sh.y - t * 0.5, L + 18, 0, -f.theta, 12), 'ink', 0.8),
      txt(sh.x + L + 24, sh.y - t * 0.5 - Math.sin(f.theta / 2) * (L + 18) + 4, `α/2 = ${fmt(f.theta / DEG, 3)}°`, 'start'),
    );
  }
  g.push(
    lead(P(cx + Math.max(B, 30) * 0.6, yTop - 5), P(cx - 92, yTop + 4), 'Punch', 'end'),
    lead(P(start.x + d.x * 18, start.y + d.y * 18), P(Math.max(cx - 238, start.x - 6), start.y - 22), 'Sheet', 'start'),
    lead(P(cx - half + 26, (yDie + yB) / 2), P(cx - half + 4, yB - 12), 'V-die', 'start'),
  );
  const strip = [['approach', 'Set'], ['bend', 'Air bending'], ['unload', 'Springback']];
  return {
    H,
    shapes: [
      clipTo(rect(0, 0, 498, H), [place(g, -111, dy)]),
      ...(sc.k ? scaleBar(94, 24, sc.k, 70) : []),
      ...chart(PX, 12, PW, 112, 'Punch force, moment balance', { xMax: 1, yMax: Fmax * 1.1, curves: [{ pts: fc.pts }], now: [f.phase === 'approach' ? 0 : f.phase === 'bend' ? u : 1, F], area: true, nowText: `F = ${fmtScaled(scaleForce(F), 3)}`, x0Text: `F_max = ${fmtScaled(scaleForce(Fmax))}`, xText: 'punch stroke' }),
      ...bendZone(PX, 132, PW, 118, { R: p.Ri, T: p.t, k: p.kba, eOut: 1 / ((2 * p.Ri) / p.t + 1), on: f.phase === 'approach' ? 0 : 1 }),
      ...vOverlay(PX, 258, PW, 118, p, p.alphaBend, sb, e, Math.max(p.Wdie * 0.5, 5 * p.t)),
    ],
    view: 'Cross section, V-die (air) bending',
    scale: sc.k ? 'To scale' : 'R and T enlarged against the die opening',
    phase: f.phase,
    stages: stagesOf(bendTimeline, Object.fromEntries(strip)),
    hud: [['Bend angle now', `${fmt((2 * f.theta) / DEG, 3)}° of ${fmt(p.alphaBend, 4)}°`], ['Bend allowance', `L_b = ${fmt(p.alphaBend * DEG * (p.Ri + p.kba * p.t), 4)} mm`], ...bendHud(p, sb, F)],
  };
}

// ───────────────────────────── U-die ─────────────────────────────

export function drawU({ p, progress, Fmax, tPx }: BendCtx): Drawing {
  const sb = springback(p);
  const dA = Number.isFinite(sb.dAlpha) ? clamp(sb.dAlpha, 0, 90) : 90;
  const sc = uScene(p.Wdie, p.Ri, p.t, tPx, dA);
  const f = uFrame(sc, progress);
  const { wp, c, rp, rd, tPx: t, y0 } = sc;
  const u = uTimeline.u(progress, 'bend');
  const b0 = uTimeline.start('bend');
  const b1 = uTimeline.end('bend');
  const fc = forceCurve((q) => uFrame(sc, lerp(b0 + 1e-6, b1 - 1e-6, q)).theta, c + rd + rp, rd + rp + t, Fmax);
  const F = f.phase === 'bend' ? fc.at(u) : 0;
  const { left, punch, xw, yB, padW } = uTools(sc, f);
  const yP = f.yPunch;
  const hP = uPunchH(sc);
  const e = uTimeline.e(progress, 'spring');
  const g: Shape[] = [
    box(cx - 238, yB, 476, 400, 'steel', { stroke: 'edge' }),
    poly(left, 'die', { stroke: 'edge', w: 1.2 }),
    poly(mirrorX(left, cx), 'die2', { stroke: 'edge', w: 1.2 }),
    box(cx - padW, f.yPad, 2 * padW, 20, 'tool2', { stroke: 'edge' }),
    box(cx - 9, f.yPad + 20, 18, 300, 'steel', { cyl: 'y', stroke: 'edge' }),
    spring(cx - padW * 0.62, f.yPad + 20, yB, 20, 6),
    spring(cx + padW * 0.62, f.yPad + 20, yB, 20, 6),
    sheetBody(f.sheet, t, 'work'),
    ...crossMarks(f.sheet, t, Math.max(8, t)),
    box(cx - 18, yP - hP - 400, 36, 402, 'steel', { cyl: 'y', stroke: 'edge' }),
    box(cx - wp / 2 - 8, yP - hP - 12, wp + 16, 13, 'steel', { stroke: 'edge' }),
    poly(punch, 'tool', { stroke: 'edge', w: 1.2, at: P(cx, yP) }),
    axis(P(cx, -80), P(cx, yB + 12)),
    ...forceDown(cx + wp / 2 + 30, yP - hP - 44, F / (Fmax || 1)),
    dim(P(xw, yB), P(cx + wp / 2 + c, yB), -15, `W = ${fmt(p.Wdie, 4)} mm`),
    lead(P(cx - 200, y0 + 60), P(cx - 222, yB - 10), 'Die', 'start'),
    lead(P(cx - wp / 2 - 2, yP - hP - 6), P(cx - wp / 2 - 44, Math.max(yP - hP + 2, -34)), 'Punch', 'end'),
    lead(P(cx + padW - 6, f.yPad + 10), P(cx + 138, yB - 10), 'Pressure pad', 'start'),
  ];
  const legMm = 4 * p.t + p.Ri;
  const chan = (th: number) => {
    const rho = ((p.Ri + p.t / 2) * Math.PI) / 2 / th;
    const flat = Math.max(p.Wdie / 2 - p.t - p.Ri, 0.6 * p.t);
    const arc = arcPts(flat, -rho, rho, Math.PI / 2, Math.PI / 2 - th, 16);
    const q = arc[arc.length - 1];
    const r = [P(0, 0), ...arc, P(q.x + Math.cos(th) * legMm, q.y - Math.sin(th) * legMm)];
    return [...mirrorX(r, 0).reverse(), ...r.slice(1)];
  };
  return {
    H,
    shapes: [
      clipTo(rect(0, 0, 498, H), [place(g, -111, 58)]),
      ...(sc.k ? scaleBar(94, 24, sc.k, 70) : []),
      ...chart(PX, 12, PW, 112, 'Punch force, moment balance', { xMax: 1, yMax: Fmax * 1.1, curves: [{ pts: fc.pts }], now: [f.phase === 'approach' ? 0 : f.phase === 'bend' ? u : 1, F], area: true, nowText: `F = ${fmtScaled(scaleForce(F), 3)}`, x0Text: `F_max = ${fmtScaled(scaleForce(Fmax))}`, xText: 'punch stroke' }),
      ...bendZone(PX, 132, PW, 118, { R: p.Ri, T: p.t, k: p.kba, eOut: 1 / ((2 * p.Ri) / p.t + 1), on: f.phase === 'approach' ? 0 : 1 }),
      ...overlay(PX, 258, PW, 118, 'Springback, true angles', chan(Math.PI / 2), chan(Math.max(0.05, (90 - dA * e) * DEG)), p.t, [`in the die (dashed): 90°, R = ${fmt(p.Ri, 3)} mm`, `free: ${fmt(sb.alphaFinal, 4)}° per bend, R_f = ${springText(sb)}`]),
    ],
    view: 'Cross section, channel bending in a U-die',
    scale: sc.k ? 'To scale' : 'R and T enlarged against the die opening',
    phase: f.phase,
    stages: stagesOf(uTimeline, { approach: 'Set', bend: 'Bend legs, push to depth', eject: 'Eject', spring: 'Springback' }),
    hud: [['Leg angle now', `${fmt(f.theta / DEG, 3)}° of 90°`], ['Bend allowance', `2 × ${fmt((Math.PI / 2) * (p.Ri + p.kba * p.t), 4)} mm`], ...bendHud(p, sb, F, f.phase === 'bend' ? 'legs vertical, wall friction only' : undefined)],
  };
}

// ───────────────────────────── wiping die ─────────────────────────────

export function drawWipe({ p, progress, Fmax, tPx }: BendCtx): Drawing {
  const sb = springback(p);
  const dA = Number.isFinite(sb.dAlpha) ? clamp(sb.dAlpha, 0, p.alphaBend) : p.alphaBend;
  const { k0, trueScale, t, rc } = wipeScale(p, tPx);
  const f = wipeFrame(p.alphaBend, dA, p.Wdie, rc, t, progress);
  const u = bendTimeline.u(progress, 'bend');
  const e = Math.min(1, bendTimeline.e(progress, 'unload') * 3);
  const s0 = bendTimeline.start('bend');
  const s1 = bendTimeline.end('bend');
  const S = rc + t + f.toolR;
  const fc = forceCurve((q) => wipeFrame(p.alphaBend, dA, p.Wdie, rc, t, lerp(s0 + 1e-6, s1 - 1e-6, q)).phi, S, S, Fmax);
  const F = f.phase === 'bend' ? fc.at(u) : f.phase === 'unload' && f.phiTarget < 89.9 * DEG ? fc.at(1) * (1 - e) : 0;
  const { yDie, corner, toolX, toolBottom } = f;
  const { die, tool, padR } = wipeTools(f, rc);
  const ySheet = yDie - t;
  const end = f.sheet[f.sheet.length - 1];
  const arc0 = P(corner.x, yDie - t / 2);
  const alpha = Math.min(p.alphaBend, 90);
  const legB = Math.max(6 * p.t, 1.5 * p.Ri);
  const L = (th: number) => {
    const rho = ((p.Ri + p.t / 2) * alpha * DEG) / th;
    const arc = arcPts(0, rho, rho, -Math.PI / 2, -Math.PI / 2 + th, 20);
    const q = arc[arc.length - 1];
    return [P(-legB, 0), ...arc, P(q.x + Math.cos(th) * legB, q.y + Math.sin(th) * legB)];
  };
  const aF = alpha * (Number.isFinite(sb.Ks) ? sb.Ks : 0);
  const g: Shape[] = [
    box(104, yDie + 168, 400, 400, 'steel', { stroke: 'edge' }),
    poly(die, 'die', { stroke: 'edge', w: 1.2 }),
    sheetBody(f.sheet, t, 'work'),
    ...crossMarks(f.sheet, t, Math.max(9, t * 0.8)),
    box(128, ySheet - 26, Math.max(30, padR - 128), 26, 'die2', { stroke: 'edge', w: 1.1 }),
    box((128 + padR) / 2 - 14, ySheet - 426, 28, 400, 'steel', { cyl: 'y', stroke: 'edge' }),
    box(toolX + 19, toolBottom - 496, 36, 402, 'steel', { cyl: 'y', stroke: 'edge' }),
    poly(tool, 'tool', { stroke: 'edge', w: 1.2, at: P(toolX, toolBottom) }),
    vec(P((128 + padR) / 2 + 30, ySheet - 66), P((128 + padR) / 2 + 30, ySheet - 30), 'force', undefined, 2.2),
    txt((128 + padR) / 2 + 38, ySheet - 50, 'F_h', 'start'),
    ...forceDown(toolX + 92, toolBottom - 100, F / (Fmax || 1)),
    circ(corner, 1.8, 'ink'),
    line([corner, P(corner.x + rc * Math.cos(-Math.PI / 4), corner.y + rc * Math.sin(-Math.PI / 4))], 'ink', 0.8),
    txt(corner.x - 8, corner.y + 14, `R = ${fmt(p.Ri, 3)} mm`, 'end'),
    lead(P(140, ySheet - 12), P(126, ySheet - 44), 'Pad', 'start'),
    lead(P(150, yDie + 130), P(136, yDie + 158), 'Die', 'start'),
    lead(P(toolX + 64, toolBottom - 40), P(toolX + 104, toolBottom - 20), 'Wiping punch', 'start'),
  ];
  if (f.phi > 4 * DEG) {
    const r = Math.min(92, Math.hypot(end.x - arc0.x, end.y - arc0.y) * 0.72);
    g.push(txt(end.x + 12 + (f.phi > 75 * DEG ? 8 : 0), Math.max(end.y + 8, arc0.y + r * 0.5), `α = ${fmt(f.phi / DEG, 3)}°`, 'start'));
  }
  return {
    H,
    shapes: [
      clipTo(rect(0, 0, 498, H), [place(g, -92, 74)]),
      ...(trueScale ? scaleBar(472, 372, k0, 70) : []),
      ...chart(PX, 12, PW, 112, 'Punch force, moment balance', { xMax: 1, yMax: Fmax * 1.1, curves: [{ pts: fc.pts }], now: [f.phase === 'approach' ? 0 : f.phase === 'bend' ? u : 1, F], area: true, nowText: `F = ${fmtScaled(scaleForce(F), 3)}`, x0Text: `F_max = ${fmtScaled(scaleForce(Fmax))}`, xText: 'punch stroke' }),
      ...bendZone(PX, 132, PW, 118, { R: p.Ri, T: p.t, k: p.kba, eOut: 1 / ((2 * p.Ri) / p.t + 1), on: f.phase === 'approach' ? 0 : 1 }),
      ...overlay(PX, 258, PW, 118, 'Springback, true angles', L(alpha * DEG), L(Math.max(0.01, lerp(alpha, aF, e) * DEG)), p.t, [`under load (dashed): α = ${fmt(alpha, 3)}°`, `released: α_f = ${fmt(aF, 4)}°, R_f = ${springText(sb)}`]),
    ],
    view: 'Cross section, edge bending with a wiping die',
    scale: trueScale ? 'Radius and thickness to scale' : 'Radius drawn smaller against the thickness',
    phase: f.phase,
    stages: stagesOf(bendTimeline, { approach: 'Clamp', bend: p.alphaBend >= 90 ? 'Bend and wipe' : 'Bend', unload: 'Springback' }),
    hud: [['Flange angle now', `${fmt(f.phi / DEG, 3)}° of ${fmt(alpha, 4)}°${p.alphaBend > 90 ? ' (limit of this die)' : ''}`], ['Clearance', `${fmt(p.t, 3)} mm = T`], ...bendHud(p, sb, F, f.phase === 'bend' ? 'flange wiped, wall friction only' : undefined)],
  };
}

// ───────────────────────────── three-roll bending ─────────────────────────────

export function drawRoll({ p, progress, Fmax }: BendCtx): Drawing {
  const sb = springback(p);
  const hs = clamp(65 + Math.sqrt(p.Wdie) * 7, 88, 128);
  const s = hs / Math.max(1e-6, p.Wdie / 2);
  const t = clamp(p.t * s, 5, 18);
  const Rload = (p.Ri + p.t / 2) * s;
  const Rfin = Number.isFinite(sb.Rf) ? (sb.Rf + p.t / 2) * s : Infinity;
  const f = rollBendFrame(hs, Rload, Rfin, t, progress);
  const small = Rload < hs * 1.6;
  const set = rollBendTimeline.e(progress, 'set');
  const rel = rollBendTimeline.e(progress, 'unload');
  const F = Fmax * Math.min(1, set * 1.6) * (1 - Math.min(1, rel * 3));
  const [a, b] = f.bottomRolls;
  const top = f.topRoll;
  const feeding = f.phase === 'feed';
  const g: Shape[] = [
    box(cx - hs - 70, a.c.y + a.r + 18, 2 * hs + 140, 20, 'steel', { stroke: 'edge' }),
    ...[a, b].map((r) => box(r.c.x - 13, r.c.y, 26, r.r + 19, 'frame', { stroke: 'edge' })),
    box(top.c.x - 13, top.c.y - 460, 26, 460, 'frame', { stroke: 'edge' }),
    sheetBody(f.plate, t, 'work'),
    ...crossMarks(f.plate, t, 14),
    ...f.bottomRolls.flatMap((r) => roll(r.c, r.r, r.angle)),
    ...roll(top.c, top.r, top.angle),
    axis(P(cx, top.c.y - 52), P(cx, a.c.y + 60)),
    dim(P(a.c.x, a.c.y + a.r + 38), P(b.c.x, b.c.y + b.r + 38), -12, `W = ${fmt(p.Wdie, 4)} mm`),
    ...(F > 0 ? [vec(P(cx + 24, top.c.y - top.r - 46), P(cx + 24, top.c.y - top.r - 8), 'force', undefined, 2.4), txt(cx + 32, top.c.y - top.r - 30, 'F', 'start'), vec(P(a.c.x - 24, a.c.y + a.r + 14), P(a.c.x - 24, a.c.y + a.r - 14), 'force', undefined, 1.8), vec(P(b.c.x + 24, b.c.y + b.r + 14), P(b.c.x + 24, b.c.y + b.r - 14), 'force', undefined, 1.8), txt(a.c.x - 32, a.c.y + a.r + 8, 'F/2', 'end'), txt(b.c.x + 32, b.c.y + b.r + 8, 'F/2', 'start')] : []),
    ...(feeding ? [...rotArrow(a.c, a.r * 0.66, -2.4, -0.7), ...rotArrow(b.c, b.r * 0.66, -2.4, -0.7), ...rotArrow(top.c, top.r * 0.66, 2.4, 0.7)] : []),
    lead(P(a.c.x - a.r * 0.7, a.c.y + 10), P(a.c.x - 64, a.c.y + 22), 'Driven rolls', 'end'),
  ];
  // bending-moment diagram of the span: M = F·x/2, plastic where M reaches the elastic limit (2/3 of M_p)
  const Mp = (Fmax * p.Wdie) / 4;
  const on = F / (Fmax || 1);
  const arcMm = (th: number, rho: number) => arcPts(0, -rho, rho, Math.PI / 2 + th / 2, Math.PI / 2 - th / 2, 60);
  const al = Math.min(p.alphaBend, 180) * DEG;
  const e = Math.min(1, rel * 1.2);
  const aF = Math.max(0.02, al * lerp(1, Number.isFinite(sb.Ks) ? sb.Ks : 0, e));
  const rho = p.Ri + p.t / 2;
  return {
    H,
    shapes: [
      clipTo(rect(0, 0, 498, H), [place(g, -111, 96)]),
      ...chart(PX, 12, PW, 112, 'Moment over the span', {
        xMax: 1,
        yMax: Mp * 1.12,
        curves: [{ pts: [[0, 0], [0.5, Mp * on], [1, 0]] }],
        now: [0.5, Mp * on],
        area: false,
        nowText: `M = ${fmt((Mp * on) / 1e6, 3)} kN·m`,
        h: [{ y: Mp, text: 'M_p = UTS·L·T²/4', left: true, below: true }],
        x0Text: 'left roll',
        xText: 'right roll',
      }),
      ...bendZone(PX, 132, PW, 118, { R: p.Ri, T: p.t, k: p.kba, eOut: 1 / ((2 * p.Ri) / p.t + 1), on: set }),
      ...overlay(PX, 258, PW, 118, 'Springback of the rolled arc', arcMm(al, rho), arcMm(aF, (rho * al) / aF), p.t, [`under the roll (dashed): R = ${fmt(p.Ri, 3)} mm`, `released: R_f = ${springText(sb)}, K_s = ${fmt(sb.Ks, 3)}`]),
    ],
    view: 'End view, three-roll (pyramid) bending',
    scale: small ? 'Radius drawn larger: below 0.8 W it cannot be rolled' : 'Radius and roll span to scale',
    phase: f.phase,
    stages: stagesOf(rollBendTimeline, { approach: 'Close', set: 'Set roll', feed: 'Feed, no slip (v = ωR)', unload: 'Springback' }),
    hud: [['Plate fed', `${fmt(f.feed / s, 3)} mm`], ['Bend allowance', `${fmt(bendAngle(p) * DEG * (p.Ri + p.kba * p.t), 4)} mm for ${fmt(p.alphaBend, 4)}°`], ['Springback', `K_s = ${fmt(sb.Ks, 3)}`], ['Radius', `${fmt(p.Ri, 3)} mm → ${springText(sb)}`], ['Centre-roll force', F > 0 ? fmtScaled(scaleForce(F)) : '0']],
  };
}

// ───────────────────────────── bead forming ─────────────────────────────

export function drawBead({ p, progress }: BendCtx): Drawing {
  const Ri = p.Dcav / 2 - p.t;
  const sb = springback(p, Ri, 180);
  const sc = beadScene(p.Dcav, p.t, sb.Ks);
  const f = beadFrame(sc, progress);
  const { Rg, re, y0, tPx: t } = sc;
  const z = 1.42;
  const m = (q: Pt) => P(250 + (q.x - cx) * z, 178 + (q.y - y0) * z);
  const die = [P(cx - 172, y0), ...arcPts(cx - Rg - re, y0 + re, re, -Math.PI / 2, 0, 6), ...arcPts(cx, y0 + re, Rg, Math.PI, 0, 40), ...arcPts(cx + Rg + re, y0 + re, re, Math.PI, 1.5 * Math.PI, 6), P(cx + 172, y0), P(cx + 172, y0 + re + Rg + 34), P(cx - 172, y0 + re + Rg + 34)].map(m);
  const N = m(f.nose);
  const r = sc.rp * z;
  const OD = 2 * sb.Rf + 2 * p.t;
  const odNow = (2 * f.rho + t) / sc.s;
  const e = beadTimeline.e(progress, 'unload');
  const sheet = f.sheet.map(m);
  const yTop = N.y - 74 - r * 0.3;
  const yB = m(P(0, y0 + re + Rg + 34)).y;
  const loadedC = m(P(cx, y0 + re));
  const g: Shape[] = [
    box(-20, yB, 560, 200, 'steel', { stroke: 'edge' }),
    poly(die, 'die', { stroke: 'edge', w: 1.2 }),
    sheetBody(sheet, t * z, 'work'),
    ...crossMarks(sheet, t * z, Math.max(9, t * z * 0.8)),
    box(250 - r * 0.6, yTop - 400, r * 1.2, 402, 'steel', { cyl: 'y', stroke: 'edge' }),
    poly([P(250 - r, yTop), ...arcPts(N.x, N.y, r, Math.PI, 0, 30), P(250 + r, yTop)], 'tool', { stroke: 'edge', w: 1.2, at: N }),
    axis(P(250, -10), P(250, yB + 14)),
    lead(P(250 + r * 0.7, yTop + 14), P(250 + r + 42, yTop + 10), 'Punch', 'start'),
    lead(P(40, yB - 30), P(30, yB - 10), 'Die', 'start'),
    ...(f.phase === 'form' ? forceDown(250 + r + 26, yTop - 60, 1) : []),
    dim(P(loadedC.x - Rg * z, yB), P(loadedC.x + Rg * z, yB), -14, `D = ${fmt(p.Dcav, 4)} mm`),
  ];
  const bead = (th: number) => {
    const rho = ((Ri + p.t / 2) * (Math.PI / 2)) / th;
    const a = arcPts(0, -rho, rho, Math.PI / 2, Math.PI / 2 - th, 30);
    const q = a[a.length - 1];
    const leg = 0.35 * p.Dcav;
    const right = [P(0, 0), ...a, P(q.x + Math.cos(th) * leg, q.y - Math.sin(th) * leg)];
    return [...mirrorX(right, 0).reverse(), ...right.slice(1)];
  };
  return {
    H,
    shapes: [
      clipTo(rect(0, 0, 498, H), g),
      ...(sc.schematic ? [] : scaleBar(94, 24, sc.s * z, 70)),
      ...overlay(PX, 12, PW, 140, 'Springback of the bead, true shape', bead(Math.PI / 2), bead(Math.max(0.05, (lerp(1, clamp(sb.Ks, 0.05, 1), e) * Math.PI) / 2)), p.t, [`in the cavity (dashed): Ø${fmt(p.Dcav, 4)} mm`, `released: outside Ø${fmt(OD, 4)} mm`]),
      ...bendZone(PX, 160, PW, 118, { R: Ri, T: p.t, k: 0.5, eOut: 1 / ((2 * Ri) / p.t + 1), on: f.phase === 'approach' ? 0 : 1 }),
      ...rows(PX, 286, PW, 90, 'Bead radii', [
        ['R_i = D/2 − T', `${fmt(Ri, 4)} mm`],
        ['R_f after springback', `${fmt(sb.Rf, 4)} mm`],
        ['K_s = α_f/α_i', fmt(sb.Ks, 4)],
        ['OD = 2R_f + 2T', `${fmt(OD, 4)} mm`],
      ], 15),
    ],
    view: 'Cross section, bead forming in a die cavity',
    scale: sc.schematic ? 'Thickness enlarged' : 'To scale',
    phase: f.phase,
    stages: stagesOf(beadTimeline, { approach: 'Set', form: 'Sheet wraps into the cavity', unload: 'Springback' }),
    hud: [['Outside Ø now', f.phase === 'approach' ? 'flat sheet' : `${fmt(odNow, 4)} mm`], ['Bend angle now', `${fmt(f.theta < 1e-6 ? 0 : (2 * f.theta) / DEG, 3)}°`], ['Springback', `K_s = ${fmt(sb.Ks, 3)}`], ['Final outside Ø', `${fmt(OD, 4)} mm (cavity ${fmt(p.Dcav, 4)} mm)`]],
  };
}
