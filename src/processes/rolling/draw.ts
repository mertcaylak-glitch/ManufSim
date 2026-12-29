/**
 * Technical drawing of the rolling variants. Geometry and kinematics come from scene.ts (tested);
 * pressures, speeds and forces come from the solved pass.
 */
import { arcPts, type Pt } from '../../core/geometry2d';
import { clamp, lerp } from '../../core/numeric';
import { fmt, fmtScaled, scaleForce, scaleTorque } from '../../core/format';
import { strainColor, strainScale } from '../../core/colormap';
import { mirrorY, rect, type Fill, type Scene, type Shape } from '../../core/shapes';
import { DEG, ON_METAL, P, TAU, axis, box, circ, clipTo, dim, distribution, inset, lead, line, mod, panel, place, poly, roll, rotArrow, sectionLines, symmetric, txt, vec } from '../../core/tech';
import type { RollingParams, RollingSolution } from './index';
import { VIEW, faceY, flatFrame, flatScene, flatStripOutline, piercingFrame, piercingHalfSection, piercingScene, ringFrame, shapeFrame, shapeScene, shellOf, tandemFrame, tandemScene, threadFrame, visualTravel } from './scene';

const { cy } = VIEW;
export const W = 760;

export interface RollDrawOpts {
  /** Slab-method roll pressure at the contact angle φ (MPa). */
  hill: (phi: number) => number;
  strain: boolean;
  work: Fill;
}

type DrawOpts = RollDrawOpts & { /** Full scale of the strain colours. */ eMax: number };

export interface Drawing extends Scene {
  H: number;
  scale?: string;
  eMax?: number;
  /** Text beside the strain colours. */
  strainNote?: string;
}

/** Magnified upper half of the roll bite at the true ratio of R, h0 and hf, with the pressure hill. */
function biteDetail(x: number, y: number, w: number, h: number, p: RollingParams, sol: RollingSolution, o: DrawOpts): Shape[] {
  const L = p.R * Math.sin(sol.alphaRad);
  const k = Math.min((w * 0.52) / L, (h * 0.34) / (p.h0 / 2));
  // a thin strip has no room for the two speed labels: they go below it
  const thin = (p.hf / 2) * k < 26;
  const yc = y + h - (thin ? 28 : 12);
  const xOut = x + w * 0.72;
  const xIn = xOut - L * k;
  const at = (phi: number): Pt => P(xOut - p.R * Math.sin(phi) * k, yc - (p.hf / 2 + p.R * (1 - Math.cos(phi))) * k);
  const n = 40;
  const phis = Array.from({ length: n + 1 }, (_, i) => sol.alphaRad * (1 - i / n));
  const arc = phis.map(at);
  const pr = phis.map((a) => o.hill(a));
  const pk = Math.max(...pr);
  const hp = Math.min(h * 0.36, 66);
  const out: Shape[] = [];
  const y0 = yc - (p.h0 / 2) * k;
  const yf = yc - (p.hf / 2) * k;
  const strip: Fill = o.strain ? { g: 'lin', a: P(xIn, 0), b: P(xOut, 0), stops: [0, 0.25, 0.5, 0.75, 1].map((f) => [f, strainColor(Math.log(p.h0 / (p.hf + p.R * (sol.alphaRad * (1 - f)) ** 2)), o.eMax)]) } : o.work;
  const rollArc = Array.from({ length: 41 }, (_, i) => at(lerp(sol.alphaRad * 1.0 + (w * 0.2) / (p.R * k), -(w * 0.3) / (p.R * k), i / 40)));
  out.push(
    poly([P(x, y0), ...arc, P(x + w, yf), P(x + w, yc), P(x, yc)], strip, { stroke: 'edge', w: 1 }),
    poly([...rollArc, P(x + w, y - 10), P(x, y - 10)], 'steel', { op: 0.5 }),
    line(rollArc, 'edge', 1.1),
    axis(P(x, yc), P(x + w, yc)),
    ...distribution(arc, pr, P(0, -1), hp / pk, 'force', 9),
  );
  if (sol.neutralOk) {
    const q = at(sol.phiN);
    const pn = o.hill(sol.phiN);
    out.push(
      line([P(q.x, thin ? yc + 23 : yc), P(q.x, q.y - (pn * hp) / pk - 8)], 'ink', 1, { dash: '4 3' }),
      txt(q.x, q.y - (pn * hp) / pk - 12, `N, ${fmt(pn, 3)} MPa`, 'middle'),
      // friction on the strip: drags it in before N, holds it back after N
      vec(P(xIn + (q.x - xIn) * 0.2, (y0 + q.y) / 2 + 9), P(xIn + (q.x - xIn) * 0.85, (y0 + q.y) / 2 + 9), ON_METAL, undefined, 1.5),
      vec(P(xOut - 1, yf + 9), P(q.x + (xOut - q.x) * 0.1, yf + 9), ON_METAL, undefined, 1.5),
      ...(thin
        ? [txt(q.x - 6, yc + 21, 'v < v_r', 'end'), txt(q.x + 6, yc + 21, 'v > v_r', 'start')]
        : [txt((xIn + q.x) / 2, (y0 + q.y) / 2 + 23, 'v < v_r', 'middle', 'on'), txt(xOut + 6, yf + 13, 'v > v_r', 'start', 'on')]),
    );
  }
  out.push(dim(P(xIn, yc + 1), P(xOut, yc + 1), -6, ''));
  return [...inset(x, y, w, h, `Roll bite, true ratio R : h₀ : h_f, L = ${fmt(sol.L, 3)} mm`, out)];
}

const cols = (o: DrawOpts, e: number): Fill => (o.strain ? (strainColor(e, o.eMax) as Fill) : o.work);

/** What the strain colours mean; none for a thread, whose strain no simple formula gives. */
export function strainNote(p: RollingParams, sol: RollingSolution): string | undefined {
  if (p.rollType === 'thread') return undefined;
  if (p.rollType === 'shape' || p.rollType === 'piercing') return `True strain ε = ln(A₀/A₁) = ${fmt(Math.log((p.rollType === 'shape' ? shapeScene(p) : piercingScene(p)).lambda), 3)} at the exit`;
  return `True strain, ε = ln(h₀/h_f) = ${fmt(sol.eps, 3)} ${p.rollType === 'tandem' ? 'after the last stand' : 'for the pass'}`;
}

/** Largest strain the drawing of a variant shows. */
function peakStrain(p: RollingParams, sol: RollingSolution): number {
  if (p.rollType === 'shape') return Math.max(sol.eps * 0.5, Math.log(shapeScene(p).lambda));
  if (p.rollType === 'piercing') return Math.log(piercingScene(p).lambda);
  return sol.eps;
}

export function rollingDrawing(p: RollingParams, sol: RollingSolution, progress: number, opts: RollDrawOpts): Drawing {
  const eMax = strainScale(peakStrain(p, sol));
  return { ...drawVariant(p, sol, progress, { ...opts, eMax }), eMax, strainNote: strainNote(p, sol) };
}

function drawVariant(p: RollingParams, sol: RollingSolution, progress: number, o: DrawOpts): Drawing {
  const rt = p.rollType ?? 'flat_2high';
  const S = visualTravel(p);
  const F = fmtScaled(scaleForce(sol.F));
  const T = fmtScaled(scaleTorque(sol.TperRoll));

  if (rt === 'flat_2high' || rt === 'flat_4high' || rt === 'cluster') {
    const sc = flatScene(p, sol);
    const f = flatFrame(sc, S, progress);
    const dy = rt === 'flat_2high' ? 96 : 92;
    const fill: Fill = o.strain ? { g: 'lin', a: P(sc.xEntry, 0), b: P(sc.xExit, 0), stops: sc.biteTop.map((q, i) => [i / (sc.biteTop.length - 1), strainColor(Math.log(sc.halfH0 / (cy - q.y)), o.eMax)]) } : o.work;
    const tops = f.rolls.filter((r) => r.c.y < cy);
    const yTop = Math.min(...tops.map((r) => r.c.y - r.r));
    const g: Shape[] = [
      axis(P(10, cy), P(720, cy)),
      poly(flatStripOutline(sc), fill, { stroke: 'edge', w: 1.1 }),
      ...f.markers.map((m) => line([P(m.x, cy - m.half + 1), P(m.x, cy + m.half - 1)], 'shade', 1, { op: 0.6 })),
      ...f.rolls.flatMap((r) => roll(r.c, r.r, r.angle, { fill: r.role === 'work' ? 'steel' : r.role === 'backup' ? 'frame' : 'ram', neck: r.r * (r.role === 'work' ? 0.36 : 0.42) })),
      ...rotArrow(f.rolls[0].c, sc.Rd * 0.62, -0.5, -2.2),
      ...rotArrow(f.rolls[1].c, sc.Rd * 0.62, 0.5, 2.2),
    ];
    if (sc.xNeutral !== null) g.push(line([P(sc.xNeutral, cy - sc.hnHalf), P(sc.xNeutral, cy + sc.hnHalf)], 'force', 1.4, { dash: '4 2' }));
    if (sc.bites) {
      g.push(
        vec(P(60, cy + sc.halfH0 + 20), P(60 + 26, cy + sc.halfH0 + 20), 'velocity'),
        txt(92, cy + sc.halfH0 + 24, `v₀ = ${fmt(sol.v0, 3)} m/s`, 'start'),
        vec(P(600, cy + sc.halfHf + 20), P(600 + (26 * p.h0) / p.hf, cy + sc.halfHf + 20), 'velocity'),
        txt(606 + (26 * p.h0) / p.hf, cy + sc.halfHf + 24, `v_f = ${fmt(sol.vf, 3)} m/s`, 'start'),
        dim(P(sc.xStart + 24, cy - sc.halfH0), P(sc.xStart + 24, cy + sc.halfH0), -30, 'h₀'),
        dim(P(sc.xEnd - 20, cy - sc.halfHf), P(sc.xEnd - 20, cy + sc.halfHf), 30, 'h_f'),
        vec(P(sc.xExit, yTop - 26), P(sc.xExit, yTop - 3), 'force', undefined, 2.4),
        txt(sc.xExit - 10, yTop - 12, `F = ${F}`, 'end'),
      );
    } else g.push(txt(60, cy + sc.halfH0 + 26, 'No bite: Δh > μ²R, the rolls skid on the strip', 'start', 'title'));
    const shapes: Shape[] = [place(g, 12, dy)];
    if (sc.bites) shapes.push(...biteDetail(502, 12, 248, dy + cy - sc.halfHf - 52, p, sol, o));
    return {
      H: rt === 'flat_2high' ? 424 : rt === 'flat_4high' ? 420 : 400,
      shapes,
      view: rt === 'flat_2high' ? 'Side view, two-high mill' : rt === 'flat_4high' ? 'Side view, four-high mill' : 'Side view, cluster (Sendzimir) mill',
      scale: sc.rollNotToScale ? 'Rolls drawn smaller than scale, bite detail to scale' : 'Strip and work rolls to scale',
      phase: sc.bites ? 'rolling' : 'no bite',
      hud: [
        ['Draft Δh', `${fmt(sol.dh, 3)} mm (limit μ²R = ${fmt(sol.dhMax, 3)} mm)`],
        ['Bite angle α', `${fmt(sol.alphaDeg, 3)}° (limit tan⁻¹μ = ${fmt(sol.alphaMaxDeg, 3)}°)`],
        ['Roll force / torque', `${F} / ${T} per roll`],
        ['Forward slip', sc.bites && (sol.neutralOk || sol.vfMeasured) ? `${fmt(sol.forwardSlip * 100, 3)} %` : 'not defined'],
      ],
    };
  }

  if (rt === 'tandem') {
    const { ns, h, y0, R, Rb, X, hs, top, map, halfAt } = tandemScene(p);
    const { travel, deg } = tandemFrame(p, progress);
    const eps = (x: number) => Math.log(hs[0] / halfAt(x));
    const fill: Fill = o.strain ? { g: 'lin', a: P(16, 0), b: P(744, 0), stops: Array.from({ length: 25 }, (_, i) => [i / 24, strainColor(eps(lerp(16, 744, i / 24)), o.eMax)]) } : o.work;
    const shapes: Shape[] = [
      axis(P(8, y0), P(752, y0)),
      poly(symmetric(top, y0), fill, { stroke: 'edge', w: 1.1 }),
      ...sectionLines(map, travel, 20, 18, 742, (x) => y0 - halfAt(x) + 1, (x) => y0 + halfAt(x) - 1, 0.6),
    ];
    X.forEach((x, i) => {
      const v = hs[0] / hs[i + 1];
      const a = deg[i];
      for (const s of [-1, 1]) {
        const c = P(x, y0 + s * (hs[i + 1] + R));
        const cb = P(x, y0 + s * (hs[i + 1] + 2 * R + Rb));
        shapes.push(...roll(cb, Rb, -s * a * (R / Rb), { fill: 'frame' }), ...roll(c, R, s * a, {}));
      }
      shapes.push(txt(x, 374, `Stand ${i + 1}`, 'middle', 'title'), txt(x, 389, `v = ${fmt((sol.v0 * h[0]) / h[i + 1], 3)} m/s`, 'middle'), txt(x, 403, `h = ${fmt(h[i + 1], 3)} mm`, 'middle', 'note'));
      if (i < ns - 1) {
        const xm = (x + X[i + 1]) / 2;
        shapes.push(vec(P(xm - 12, y0 - hs[i + 1] - 16), P(xm - 12 + Math.min(10 + 9 * v, (X[i + 1] - x) * 0.26), y0 - hs[i + 1] - 16), 'velocity', undefined, 1.4));
      }
    });
    return {
      H: 410,
      shapes: [clipTo(rect(0, 0, W, 360), shapes.filter((s) => s.k !== 'text')), ...shapes.filter((s) => s.k === 'text')],
      view: `Side view, ${ns}-stand tandem mill`,
      scale: 'Thickness enlarged, reduction ratios to scale',
      phase: 'continuous rolling',
      hud: [
        ['Reduction per stand', `${h.slice(1).map((q, i) => Math.round((1 - q / h[i]) * 100)).filter((q, i, a) => i === 0 || q !== a[0]).join(' / ')} %`],
        ['Continuity', 'h₀v₀ = h₁v₁ = … = h_f v_f'],
        ['Speed ratio v_f / v₀', `× ${fmt(p.h0 / p.hf, 3)}`],
        ['Speed mismatch', 'too fast downstream: strip tears; too slow: it loops'],
      ],
    };
  }

  if (rt === 'shape') {
    const sc = shapeScene(p);
    const f = shapeFrame(sc, S, progress);
    const xEnd = 430;
    const top = [P(20, cy - sc.bloomHalf), ...sc.biteTop, P(xEnd, cy - sc.webHalf)];
    const halfAt = (x: number) => (x <= sc.xEntry ? sc.bloomHalf : x >= sc.xExit ? sc.webHalf : cy - faceY(sc.biteTop, x));
    const c1 = P(sc.xExit, cy - sc.webHalf - sc.rS);
    const c2 = P(sc.xExit, cy + sc.webHalf + sc.rS);
    const collar = sc.rS - 18;
    const g: Shape[] = [
      axis(P(8, cy), P(xEnd + 16, cy)),
      // flanges stand proud behind the web
      ...[-1, 1].map((s) => poly([P(sc.xExit - 4, cy + s * sc.webHalf), P(xEnd, cy + s * sc.webHalf), P(xEnd, cy + s * sc.flangeHalf), P(sc.xExit + 16, cy + s * sc.flangeHalf)], o.strain ? (strainColor(Math.log(sc.lambda) * 0.6, o.eMax) as Fill) : 'fresh', { stroke: 'edge', op: 0.75 })),
      poly(symmetric(top, cy), cols(o, sol.eps * 0.5), { stroke: 'edge', w: 1.1 }),
      ...f.markers.filter((x) => x < xEnd - 2 && x > 22).map((x) => line([P(x, cy - halfAt(x) + 1), P(x, cy + halfAt(x) - 1)], 'shade', 0.9, { op: 0.6 })),
      ...roll(c1, sc.rS, f.angle, {}),
      ...roll(c2, sc.rS, -f.angle, {}),
      circ(c1, collar, undefined, { stroke: 'edge', w: 0.8, dash: '4 3' }),
      circ(c2, collar, undefined, { stroke: 'edge', w: 0.8, dash: '4 3' }),
      ...rotArrow(c1, sc.rS + 9, -0.8, -1.8),
      vec(P(34, cy + sc.bloomHalf + 18), P(62, cy + sc.bloomHalf + 18), 'velocity'),
      txt(68, cy + sc.bloomHalf + 22, 'v₀', 'start'),
      vec(P(360, cy + sc.flangeHalf + 18), P(360 + 28 * sc.lambda, cy + sc.flangeHalf + 18), 'velocity'),
      txt(366 + 28 * sc.lambda, cy + sc.flangeHalf + 22, 'v₁', 'start'),
    ];
    const iy = 168;
    const sec: Shape[] = [
      poly(sc.inset.grooveTop, 'tool', { stroke: 'edge', w: 1.1 }),
      poly(sc.inset.grooveBot, 'tool2', { stroke: 'edge', w: 1.1 }),
      poly(sc.inset.beam, cols(o, Math.log(sc.lambda)), { stroke: 'edge', w: 1.2 }),
      poly(sc.inset.bloom, 'none', { stroke: 'ink', w: 1, dash: '5 3' }),
    ];
    return {
      H: 340,
      shapes: [place(g, 10, 36), place(sec, 610, iy, 1.35), axis(P(610, 40), P(610, 296)), axis(P(502, iy), P(718, iy)), txt(610, 34, 'Section at the roll gap', 'middle', 'title'), txt(610, 316, 'dashed: entering bloom', 'middle', 'note')],
      view: 'Side view and section of one groove pass',
      scale: 'Section areas to scale, sizes adapted',
      phase: 'groove pass',
      hud: [
        ['Elongation λ = A₀/A₁', fmt(sc.lambda, 3)],
        ['Bar speed', `v₁ = ${fmt(sc.lambda, 3)} v₀`],
        ['Roll pass design', 'web and flanges must elongate equally, or the beam warps and cracks'],
        ['F (flat-rolling estimate)', F],
      ],
    };
  }

  if (rt === 'ring') {
    const f0 = ringFrame(p, progress);
    // the final ring and the main roll fill the left part of the picture
    const RoEnd = ringFrame(p, 1).ring.Ro;
    const z = clamp(380 / (2 * f0.main.r + 2 * RoEnd + 20), 0.9, 1.55);
    const at = (q: Pt) => P(24 + (q.x - (f0.main.c.x - f0.main.r)) * z, 158 + (q.y - cy) * z);
    const big = <R extends { c: Pt; r: number }>(q: R): R => ({ ...q, c: at(q.c), r: q.r * z });
    const f = { ...f0, main: big(f0.main), mandrel: big(f0.mandrel), ring: { ...f0.ring, c: at(f0.ring.c), Ro: f0.ring.Ro * z, Ri: f0.ring.Ri * z } };
    const y0 = 158;
    const { c, Ro, Ri } = f.ring;
    const ring: Shape[] = [
      poly(arcPts(c.x, c.y, Ro, 0, TAU, 96), cols(o, Math.log(p.h0 / f.wallMm)), { holes: [arcPts(c.x, c.y, Ri, 0, TAU, 96)], stroke: 'edge', w: 1.2 }),
      ...Array.from({ length: 12 }, (_, i) => {
        const a = f.ring.angle * DEG + (i * TAU) / 12;
        return line([P(c.x + (Ri + 1) * Math.cos(a), c.y + (Ri + 1) * Math.sin(a)), P(c.x + (Ro - 1) * Math.cos(a), c.y + (Ro - 1) * Math.sin(a))], i === 0 ? 'accent' : 'shade', i === 0 ? 2 : 0.9, { op: i === 0 ? 1 : 0.6 });
      }),
    ];
    const g: Shape[] = [
      ...roll(f.main.c, f.main.r, f.main.angle, {}),
      ...ring,
      ...roll(f.mandrel.c, f.mandrel.r, f.mandrel.angle, { fill: 'frame' }),
      ...rotArrow(f.main.c, f.main.r + 9, -2.4, -1.5),
      ...rotArrow(c, Ro + 10, -0.9, -1.7),
      vec(P(f.mandrel.c.x + f.mandrel.r + 36, y0), P(f.mandrel.c.x + f.mandrel.r + 6, y0), 'force', undefined, 2.2),
      // guide rolls keep the ring centred
      ...[-1, 1].flatMap((s) => roll(P(c.x + (Ro + 16) * 0.5, y0 + s * (Ro + 16) * 0.866), 16, -(f.ring.angle * Ro) / 16, { neck: 4 })),
      lead(P(f.main.c.x - 30, y0 + 50), P(70, 302), 'Driven main roll', 'middle'),
      lead(P(f.mandrel.c.x, y0 + f.mandrel.r * 0.6), P(f.mandrel.c.x - 6, 318), 'Pressure (mandrel) roll', 'middle'),
      lead(P(c.x + (Ro + 16) * 0.5 + 6, y0 + (Ro + 16) * 0.866 + 6), P(Math.min(470, c.x + Ro * 0.5 + 60), 302), 'Guide roll', 'middle'),
    ];
    // axial section of the ring with the conical axial rolls
    const sx = 610;
    const sy = 172;
    const hR = 54;
    const k = clamp(84 / (RoEnd * z), 0.3, 1);
    const sec: Shape[] = [
      axis(P(sx, 40), P(sx, 320)),
      ...[-1, 1].flatMap((s) => [poly(rect(sx + (s > 0 ? Ri * k : -Ro * k), sy - hR, (Ro - Ri) * k, 2 * hR), cols(o, Math.log(p.h0 / f.wallMm)), { stroke: 'edge', w: 1.1 })]),
      ...[-1, 1].map((s) => poly([P(sx + Ri * k - 16, sy + s * hR), P(sx + Ro * k + 34, sy + s * hR), P(sx + Ro * k + 34, sy + s * (hR + 34)), P(sx + Ri * k - 16, sy + s * (hR + 3))], 'steel', { stroke: 'edge' })),
      ...[-1, 1].map((s) => vec(P(sx + Ro * k + 14, sy + s * (hR + 62)), P(sx + Ro * k + 14, sy + s * (hR + 38)), 'force')),
      dim(P(sx - Ro * k, sy + hR), P(sx + Ro * k, sy + hR), -74, 'ØD'),
      txt(sx, 30, 'Axial section', 'middle', 'title'),
      lead(P(sx + Ro * k + 26, sy - hR - 12), P(sx + Ro * k + 22, 44), 'Axial rolls', 'middle'),
    ];
    return {
      H: 340,
      shapes: [...g, ...sec],
      view: 'Plan view and axial section',
      scale: 'Wall and diameter growth to scale (volume constant)',
      phase: progress < 1 ? 'wall thins, ring grows' : 'final diameter',
      hud: [
        ['Wall', `${fmt(f.wallMm, 3)} mm (${p.h0} → ${p.hf} mm)`],
        ['Mean diameter', `× ${fmt(p.h0 / f.wallMm, 3)}, since D_m·t = const`],
        ['Ring height', `${p.w} mm, held by the axial rolls`],
        ['F (flat-rolling estimate)', F],
      ],
    };
  }

  if (rt === 'thread') {
    const f = threadFrame(p, progress);
    const cR = f.c;
    const topPoly = [...f.topFace, P(f.topFace[f.topFace.length - 1].x, cy - f.rBlank - 50), P(f.topFace[0].x, cy - f.rBlank - 50)];
    const botPoly = [...f.botFace, P(f.botFace[f.botFace.length - 1].x, cy + f.rBlank + 50), P(f.botFace[0].x, cy + f.rBlank + 50)];
    const a = f.blankAngle * DEG;
    const g: Shape[] = [
      circ(cR, f.rMajorNow, o.work, { stroke: 'edge', w: 1.2 }),
      circ(cR, f.rRootNow, undefined, { stroke: 'edge', w: 0.8, dash: '4 3' }),
      line([cR, P(cR.x + (f.rRootNow - 2) * Math.cos(a), cR.y + (f.rRootNow - 2) * Math.sin(a))], 'accent', 2.2, { cap: 'round' }),
      line([P(cR.x - 5, cR.y), P(cR.x + 5, cR.y)], 'edge', 0.8),
      line([P(cR.x, cR.y - 5), P(cR.x, cR.y + 5)], 'edge', 0.8),
      poly(topPoly, 'tool', { stroke: 'edge', w: 1.2, op: 0.94 }),
      poly(botPoly, 'die2', { stroke: 'edge', w: 1.2, op: 0.94 }),
      ...rotArrow(cR, Math.max(10, f.rRootNow * 0.6), 1.9, 4.2),
      vec(P(cR.x - 22, cy - f.rBlank - 62), P(cR.x + 26, cy - f.rBlank - 62), 'velocity', undefined, 2),
      txt(cR.x + 32, cy - f.rBlank - 58, 'v', 'start'),
      vec(P(cR.x + f.rMajorNow + 4, cy), P(cR.x + f.rMajorNow + 28, cy), 'velocity'),
      txt(cR.x + f.rMajorNow + 34, cy + 4, 'v/2', 'start'),
    ];
    // side view of the screw: thread depth grows with the die penetration
    const x0 = 604;
    const y0 = 160;
    const pit = 15;
    const depth = (f.rMajorNow - f.rRootNow) * 0.9;
    const R0 = f.rBlank * 0.9;
    const prof = (s: 1 | -1): Pt[] => {
      const pts: Pt[] = [];
      for (let i = 0; i <= 64; i++) {
        const x = i * 1.5;
        const u = mod(x / pit + (s > 0 ? 0 : 0.5) + (f.blankAngle / 360) * 0, 1);
        pts.push(P(x0 - 48 + x, y0 - s * (R0 + depth * (Math.abs(u - 0.5) * 2 - 0.5))));
      }
      return pts;
    };
    const up = prof(1);
    const lo = prof(-1);
    const body = [...up, ...[...lo].reverse()];
    const side: Shape[] = [
      box(x0 - 48 - 30, y0 - R0 * 1.5, 30, R0 * 3, 'work', { cyl: 'x', stroke: 'edge' }),
      poly(body, o.work, { cyl: 'x', stroke: 'edge', w: 1.1 }),
      clipTo(body, Array.from({ length: 9 }, (_, i) => line([P(x0 - 48 + i * pit, y0 - R0 - 8), P(x0 - 48 + i * pit + pit / 2, y0 + R0 + 8)], 'edge', 0.9, { op: 0.6 * clamp(depth / 4, 0, 1) }))),
      axis(P(x0 - 96, y0), P(x0 + 70, y0)),
      txt(x0 - 10, y0 + R0 + 34, 'Screw, side view', 'middle', 'note'),
      ...inset(x0 - 96, 232, 228, 92, 'Grain flow: rolled / cut', [
        ...[0, 1].flatMap((c) => {
          const bx = x0 - 84 + c * 112;
          const th = Array.from({ length: 61 }, (_, i) => P(bx + i * 1.6, 296 - 26 * Math.abs(mod(i / 20, 1) - 0.5) * 2));
          return [
            poly([...th, P(bx + 96, 322), P(bx, 322)], 'fresh', { stroke: 'edge' }),
            clipTo([...th, P(bx + 96, 322), P(bx, 322)], [0, 1, 2, 3, 4, 5].map((k) => line(Array.from({ length: 61 }, (_, i) => P(bx + i * 1.6, 276 + k * 8 + (c === 0 ? 20 - 20 * Math.abs(mod(i / 20, 1) - 0.5) * 2 * Math.exp(-k * 0.35) - 20 + 14 : 0))), 'shade', 0.8))),
          ];
        }),
      ]),
    ];
    // the moving die is longer than the view: it ends there in a break line
    const wave = (x: number, a: number, b: number) => Array.from({ length: 25 }, (_, i) => P(x + 2.4 * Math.sin((lerp(a, b, i / 24) * TAU) / 26), lerp(a, b, i / 24)));
    const [xl, xh] = [f.topFace[0].x - 60, f.topFace[3].x - 60];
    const yTopDie = cy - f.rBlank - 50 + 28;
    const brk = (x: number) => (xl < x && xh > x ? [line(wave(x, yTopDie, faceY(f.topFace, x + 60) + 28), 'edge', 1.2)] : []);
    return {
      H: 336,
      shapes: [clipTo([...wave(5, 0, 336).reverse(), ...wave(495, 0, 336)], [place(g, -60, 28)]), ...brk(5), ...brk(495), ...side],
      view: 'End view of the blank between flat dies',
      scale: f.schematic ? 'Penetration limited for clarity' : 'Root, pitch and crest diameters to scale',
      phase: f.rRootNow > f.rRoot + 0.1 ? 'dies penetrate on the entry ramp' : 'full depth: rounding and finishing',
      hud: [
        ['Root / crest diameter', `${fmt((p.h0 * f.rRootNow) / f.rBlank, 3)} / ${fmt((p.h0 * f.rMajorNow) / f.rBlank, 3)} mm`],
        ['Volume constancy', 'blank Ø ≈ pitch Ø, no chips'],
        ['Kinematics', 'pure rolling: blank centre moves at v/2'],
        ['Strength', 'unbroken grain flow and compressive residual stress at the root'],
      ],
    };
  }

  // Mannesmann piercing
  const sc = piercingScene(p);
  const shell = shellOf(p);
  const f = piercingFrame(sc, progress);
  const up = piercingHalfSection(f);
  const rollTop = sc.rollProfile.map((q) => P(q.x, cy - q.y));
  const rollPoly = [...rollTop, P(rollTop[rollTop.length - 1].x, cy - sc.rO - 58), P(sc.xGorge, cy - sc.rO - 70), P(rollTop[0].x, cy - sc.rB - 58)];
  const plugUp = sc.ogive.map((q) => P(q.x, cy - q.y));
  const plug = [...plugUp, ...[...plugUp].reverse().map((q) => P(q.x, 2 * cy - q.y))];
  const stripes = [0, 1, 2, 3, 4, 5].map((i) => i * (TAU / 6) + f.theta).filter((phi) => Math.sin(phi) > 0.05).map((phi) => f.outer.map((q) => P(q.x, cy - q.y * Math.cos(phi))));
  // chalk lines on the barrel rolls: the rolls turn against the billet, so their front moves up in both
  const rollLines = [-1, 1].flatMap((s) => [0, 1, 2, 3, 4].map((i) => (i * TAU) / 5 + (f.theta * sc.rB) / 34).filter((phi) => Math.sin(phi) > 0.05).map((phi) => {
    const n = rollTop.length;
    const far = (q: Pt) => (q.x <= sc.xGorge ? lerp(rollPoly[n + 2].y, rollPoly[n + 1].y, (q.x - rollTop[0].x) / (sc.xGorge - rollTop[0].x)) : lerp(rollPoly[n + 1].y, rollPoly[n].y, (q.x - sc.xGorge) / (rollTop[n - 1].x - sc.xGorge)));
    const v = (1 + s * Math.cos(phi)) / 2; // 0 on the side of the billet, 1 on the far side
    return line(rollTop.map((q) => (s < 0 ? P(q.x, lerp(q.y, far(q), v)) : P(q.x, 2 * cy - lerp(q.y, far(q), v)))), 'edge', 0.9, { op: 0.35 });
  }));
  const th = f.theta;
  const ex = 654;
  const ey = 92;
  const g: Shape[] = [
    axis(P(10, cy), P(720, cy)),
    poly(up, o.strain ? (strainColor(Math.log(sc.lambda), o.eMax) as Fill) : 'hot', { stroke: 'edge', w: 1 }),
    poly(mirrorY(up, cy), o.strain ? (strainColor(Math.log(sc.lambda), o.eMax) as Fill) : 'hot', { stroke: 'edge', w: 1 }),
    ...stripes.map((s) => line(s.filter((q) => q.x < sc.xTip - 4), 'edge', 0.8, { op: 0.5 })),
    poly(plug, 'brass', { stroke: 'edge', w: 1.2 }),
    box(sc.xOgiveEnd, cy - Math.min(8, sc.rP * 0.6), 900, Math.min(16, sc.rP * 1.2), 'steel', { cyl: 'x', stroke: 'edge' }),
    poly(rollPoly, 'steel', { cyl: 'x', stroke: 'edge', w: 1.2 }),
    poly(mirrorY(rollPoly, cy), 'steel', { cyl: 'x', stroke: 'edge', w: 1.2 }),
    ...rollLines,
    ...(f.tail + 40 < rollTop[0].x ? [vec(P(f.tail + 6, cy + sc.rB + 22), P(f.tail + 34, cy + sc.rB + 22), 'velocity')] : []),
    ...(Math.min(640, f.front) - 50 > rollTop[rollTop.length - 1].x ? [vec(P(Math.min(640, f.front) - 44, cy + sc.rO + 22), P(Math.min(640, f.front) - 44 + 28 * sc.lambda, cy + sc.rO + 22), 'velocity')] : []),
    lead(P(sc.xTip + 40, cy), P(sc.xTip + 150, cy + sc.rO + 92), 'Piercing plug on its bar', 'middle'),
    lead(P(240, cy - sc.rB - 34), P(120, cy - 104), 'Barrel rolls, axes skewed ±β', 'middle'),
  ];
  const end: Shape[] = [
    box(ex - 92, 12, 184, 152, 'var(--panel)', { stroke: 'var(--border)' }),
    txt(ex - 84, 26, 'End view ahead of the plug', 'start', 'note'),
    ...roll(P(ex - 52, ey), 30, ((th / DEG) * 21.5) / 30, {}),
    ...roll(P(ex + 52, ey), 30, ((th / DEG) * 21.5) / 30, {}),
    circ(P(ex, ey), 21.5, 'hot', { stroke: 'edge', w: 1.1 }),
    line([P(ex, ey), P(ex + 20 * Math.cos(-th), ey + 20 * Math.sin(-th))], 'edge', 1.4),
    vec(P(ex - 34, ey), P(ex - 23, ey), 'velocity'),
    vec(P(ex + 34, ey), P(ex + 23, ey), 'velocity'),
    vec(P(ex, ey - 4), P(ex, ey - 18), 'force', undefined, 1.8),
    vec(P(ex, ey + 4), P(ex, ey + 18), 'force', undefined, 1.8),
    circ(P(ex, ey), 2.4, 'bg', { stroke: 'edge', w: 0.8 }),
    txt(ex, 142, 'compression across the rolls,', 'middle', 'note'),
    txt(ex, 154, 'tension opens a cavity in the centre', 'middle', 'note'),
  ];
  return {
    H: 366,
    shapes: [place(g, 10, 74), panel(end)],
    view: 'Axial section, Mannesmann process',
    scale: sc.schematic ? 'Wall limited to keep the tube area below the billet area' : 'Billet, wall and tube area to scale',
    phase: progress < 1 ? 'billet spirals over the plug' : 'shell pierced',
    hud: [
      ['Elongation λ', `A_billet/A_tube = ${fmt(sc.lambda, 3)}`],
      ['Shell speed', `${fmt(sc.lambda, 3)} × billet speed`],
      ['Skew angle β', `≈ ${sc.betaDeg}°, gives the axial feed πD·tan β per turn`],
      ['Shell', `Ø${fmt(shell.D, 4)} × ${fmt(p.hf, 3)} mm, bore Ø${fmt(shell.bore, 4)} mm`],
    ],
  };
}
