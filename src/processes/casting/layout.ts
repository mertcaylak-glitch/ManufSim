/**
 * Layouts of the casting drawings: positions, sizes and motions in drawn px (y down), without any shapes. The 2D sheets
 * (draw*.ts) and the 3D scenes (solid.ts) read the same numbers from here.
 */
import { arcPts, offsetPath, type Pt } from '../../core/geometry2d';
import { clamp, lerp, linspace } from '../../core/numeric';
import { rect } from '../../core/shapes';
import { P, TAU, pathLen } from '../../core/tech';
import { hasCore, mushWidth, partArea, partDims, partSize, ramp, smooth, type CastCtx } from './parts';
import { slushOutflow } from './slushPour';
import { SLUSH_BORE, bowPath, boreRadius, feeding, fillLevel, frozen, holeDepth, segmentHeight, shotFrame, slushFrame, strandShell, type Vessel } from './scene';

export const SAND_L = 23;
export const SAND_R = 479;
export const RUN = 9;

export interface DieSet {
  xp: number;
  yTop: number;
  yBot: number;
  wE: number;
  wC: number;
  /** Cavity: thickness across the parting plane, length along it, top edge. */
  ac: number;
  al: number;
  yCav: number;
  round: boolean;
  hole: number;
  /** Height at which the metal arrives in the parting plane and the slug that freezes there. */
  yFeed: number;
  slug: Pt[];
  /** Opening in the cover die for the slug / sleeve. */
  port: Pt[];
  open: number;
  push: number;
  drop: number;
  fill: number;
  fC: number;
  solidifying: boolean;
  travel: number;
}

/** Sand, investment and permanent mould: section with sprue, runner, gate, part and riser (drawn px, y down). */
export function gravityLayout(ctx: CastCtx) {
  const { p, sol, tm } = ctx;
  const { w: wMm, h: hMm, round } = partSize(p);
  const invest = p.castType === 'shell_investment';
  const metalMould = p.castType === 'permanent_mold';
  const top = p.riserType === 'top';
  const flat = hMm < 0.4 * wMm; // thin plates lie in the drag, other parts are split at mid-height
  const below = flat ? hMm : hMm / 2;
  const above = hMm - below;
  const rise = top ? above + p.Hriser : Math.max(above, p.Hriser);

  // ── scale: one px/mm for the whole section if sprue, part and riser allow it
  const yTop = 48;
  const fixedW = 30 + 30 + 16 + (top ? 0 : 20) + 22;
  const k1 = Math.min((SAND_R - SAND_L - fixedW) / (sol.D1 + wMm + (top ? 0 : p.Driser)), 272 / (p.h2 + below));
  const single = rise < p.h2 * 0.97 && k1 * wMm > 56 && k1 * hMm > 11 && k1 * p.Driser > 16 && k1 * p.h2 > 110;
  const k = single ? k1 : Math.min(300 / (wMm + (top ? 0 : p.Driser)), (invest ? 71 : 87) / below, 178 / rise, 3e3);
  const ks = single ? k1 : 205 / p.h2;
  const D2 = clamp(sol.D2 * ks, 6, 46);
  const D1 = clamp(sol.D1 * ks, D2 + 1.5, 60);
  const boreTrue = Math.abs(D2 / (sol.D2 * ks) - 1) < 0.02 && Math.abs(D1 / (sol.D1 * ks) - 1) < 0.02;
  const yP = yTop + p.h2 * ks; // parting plane = sprue base
  const Y = (z: number) => yP - z * k;

  // ── cavity
  const bw = D1 + 30;
  const xs = SAND_L + 14 + bw / 2;
  const xC = xs + bw / 2 + 16;
  const cW = wMm * k;
  const cT = Y(above);
  const cB = Y(-below);
  const cH = cB - cT;
  const cc = P(xC + cW / 2, (cT + cB) / 2);
  const hRun = clamp(D2, 6, 26);
  const hGate = clamp(hRun * 0.7, 4, Math.max(4, below * k * 0.75));
  // the gate must reach a round part, whose chord at the gate is shorter than its diameter
  const chord = round ? cW / 2 - Math.sqrt(Math.max(0, (cW / 2) ** 2 - (hGate * 0.5) ** 2)) : 0;
  const xGate = xC + chord + 1;
  const rW = p.Driser * k;
  const rH = p.Hriser * k;
  const core = hasCore(p);
  const wall = core ? (cW * (1 - p.holeD / wMm)) / 2 : cW;
  const hl = holeDepth(p, hMm) * k; // drawn depth of the core
  const blind = core && hl < cH - 0.5;
  const hNeck = clamp(Math.min(rW, below * k) * 0.55, 4, Math.max(4, below * k * 0.8));
  const xR = top ? (core ? xC + cW - wall / 2 - rW / 2 : cc.x - rW / 2) : xC + cW + 20;
  const zR0 = top ? above : -hNeck / k;
  const rT = Y(zR0 + p.Hriser);
  const rB = Y(zR0);
  const xEnd = top ? Math.max(xC + cW, xR + rW) : xR + rW;
  const right = Math.min(SAND_R, Math.max(xEnd + 24, 300));
  const yBot = Math.max(cB, yP + hRun + 8) + (invest ? 14 : 20);

  // D(h) = D₂ (h₂/h)^¼ between the sprue top and the choke
  const spr = Array.from({ length: 13 }, (_, i) => {
    const h = lerp(p.h1, p.h2, i / 12);
    return { y: yTop + h * ks, r: lerp(D1, D2, (Math.pow(p.h2 / p.h1, 0.25) - Math.pow(p.h2 / h, 0.25)) / Math.max(1e-9, Math.pow(p.h2 / p.h1, 0.25) - 1)) / 2 };
  });
  const ySp = spr[0].y;
  const sprue = (s: number, y1 = yP): Pt[] => {
    const q = spr.filter((a) => a.y <= y1 + 0.01);
    return [...q.map((a) => P(xs - a.r * s, a.y)), ...q.map((a) => P(xs + a.r * s, a.y)).reverse()];
  };
  const basin = [P(xs - bw / 2, yTop - 4), P(xs + bw / 2, yTop - 4), P(xs + bw / 2 - 4, ySp), P(xs - bw / 2 + 4, ySp)];
  const well = rect(xs - D2 / 2 - 5, yP, D2 + 10, hRun + 7);
  const runner = rect(xs, yP, xGate - 14 - xs, hRun);
  const gate = [P(xGate - 14, yP), P(xGate, yP), P(xGate, yP + hGate), P(xGate - 14, yP + hRun)];
  const neck = rect(xC + cW - chord - 1, yP, 22 + chord, hNeck);
  const body = round ? arcPts(cc.x, cc.y, cW / 2, 0, TAU, 48) : rect(xC, cT, cW, cH);
  const riser = rect(xR, rT, rW, rB - rT);
  // a top riser reaches down to the surface of a round part, which falls away from its highest point
  const sag = top && round ? cW / 2 - Math.sqrt((cW / 2) ** 2 - Math.min(rW / 2, 0.49 * cW) ** 2) : 0;
  const joint = sag > 0 ? rect(cc.x - Math.min(rW / 2, 0.49 * cW), rB, Math.min(rW, 0.98 * cW), sag) : undefined;
  const pieces: Pt[][] = [basin, sprue(1), well, runner, gate, ...(top ? [] : [neck]), body, riser, ...(joint ? [joint] : [])];
  const Aris = (Math.PI * p.Driser ** 2) / 4;
  const vessels: Vessel[] = [
    { z0: -below, z1: above, area: (z) => partArea(p, z + below) },
    { z0: zR0, z1: zR0 + p.Hriser, area: () => Aris },
  ];
  const zL = fillLevel(vessels, tm.cavityRiseFrac);
  const yL = Y(zL);
  const pour = tm.fillPhase;
  const freezingNow = tm.solidPhase > 0;
  const sprueU = clamp(pour / 0.09, 0, 1);
  const runU = clamp((pour - 0.08) / 0.07, 0, 1);
  const tsGate = p.Cmold * Math.pow(sol.D2 / 4, p.nChv);
  const fg = tm.frac(tsGate);
  const fC = tm.castSolidFrac;
  const fR = tm.riserSolidFrac;
  const feed = feeding({ Rr: p.Driser / 2, Hr: p.Hriser, Vc: sol.Vcast, dims: partDims(p), s: p.shrinkage / 100, tsC: sol.tsCast, tsR: sol.tsRiser, n: p.nChv }, tm.tNow);
  const unfed = sol.tsRiser < sol.tsCast;
  return { h1: p.h1, h2: p.h2, wMm, hMm, round, invest, metalMould, top, flat, below, above, rise, yTop, fixedW, k1, single, k, ks, D2, D1, boreTrue, yP, Y, bw, xs, xC, cW, cT, cB, cH, cc, hRun, hGate, chord, xGate, rW, rH, core, wall, hl, blind, hNeck, xR, zR0, rT, rB, xEnd, right, yBot, spr, ySp, sprue, basin, well, runner, gate, neck, body, riser, sag, joint, pieces, Aris, vessels, zL, yL, pour, freezingNow, sprueU, runU, tsGate, fg, fC, fR, feed, unfed };
}

/** Outlines in the die set: cavity, runner, overflow and the ejector pins. */
export function dieSetLayout(d: DieSet) {
  const { xp } = d;
  const ex = (x: number) => x - d.open;
  const cx = d.round ? xp : xp - d.ac / 2;
  const yB = d.yCav + d.al;
  const disc = arcPts(cx, d.yCav + d.al / 2, d.al / 2, 0, TAU, 48);
  const cav = d.round ? disc : rect(xp - d.ac, d.yCav, d.ac, d.al);
  const runner = [P(xp - RUN, d.yFeed), P(xp - RUN, yB + 6), P(xp - 4, yB - 1), P(xp, yB - 1), P(xp, d.yFeed)];
  const over = [P(xp - 12, d.yCav - 18), P(xp, d.yCav - 18), P(xp, d.yCav - 6), P(xp - 2.4, d.yCav - 6), P(xp - 2.4, d.yCav + (d.round ? 1 : 0)), P(xp - 5, d.yCav + (d.round ? 1 : 0)), P(xp - 5, d.yCav - 6), P(xp - 12, d.yCav - 6)];
  const xE = xp - d.wE;
  const pins = [0.22, 0.78].map((u) => d.yCav + d.al * u);
  const xFace = d.round ? cx - (d.al / 2) * Math.sqrt(1 - 0.56 ** 2) : xp - d.ac;
  return { xp, ex, cx, yB, disc, cav, runner, over, xE, pins, xFace };
}

/** Cold-chamber machine: part, shot sleeve and the motion of plunger, die and ejector. */
export function dieCastLayout(c: CastCtx) {
  const { p, sol, tm } = c;
  const s = partSize(p);
  const alMm = p.shape === 'plate' ? p.a : s.w;
  const acMm = p.shape === 'plate' || p.shape === 'cylinder' ? p.cDim : s.w;
  const k = Math.min((s.round ? 104 : 54) / acMm, (s.round ? 104 : 142) / alMm);
  const al = Math.max(10, alMm * k);
  const ac = Math.max(5, acMm * k);
  const xp = 240;
  const yCav = 62 + (142 - Math.min(142, al)) / 2;
  const ySl = 258;
  const xs = 452;
  const biscuit = 22;
  // sleeve bore from the metal volume: half full at the start, swept volume of the fast shot = casting
  const xFull = xp + (xs - xp) * 0.5;
  const Dtrue = Math.sqrt((4 * sol.Vcast * k ** 3) / (Math.PI * (xFull - xp - biscuit)));
  const D = clamp(Dtrue, 14, 54);
  const u = tm.fillPhase;
  const pourU = ramp(u, 0, 0.32);
  const shot = shotFrame(xp, xs, xp + biscuit, D, 0.5, ramp(u, 0.36, 1), 0.5);
  const depth = u < 0.36 ? segmentHeight(D, 0.5 * pourU) : shot.depth;
  const ej = tm.ejectPhase;
  const open = (ac * (s.round ? 0.5 : 1) + (s.round ? ac * 0.5 : 0) + biscuit + 10) * smooth(ramp(ej, 0, 0.42));
  const pushMax = ac * (s.round ? 0.5 : 1) + 3;
  const push = pushMax * smooth(ramp(ej, 0.45, 0.65));
  const drop = 372 * ramp(ej, 0.66, 1) ** 2; // the casting falls out of the picture
  const solidifying = tm.solidPhase > 0;
  const slug = rect(xp, ySl - D / 2, biscuit, D);
  // after the casting is solid the plunger follows the biscuit out, then returns
  const follow = Math.min(open, 14);
  const back = smooth(ramp(ej, 0.45, 0.95));
  const xPl = ej > 0 ? lerp(xp + biscuit - follow, xs, back) : u < 0.36 ? xs : shot.x;
  const yB = ySl + D / 2;
  return { s, alMm, acMm, k, al, ac, xp, yCav, ySl, xs, biscuit, xFull, Dtrue, D, u, pourU, shot, depth, ej, open, pushMax, push, drop, solidifying, slug, follow, back, xPl, yB };
}

/** Hot-chamber machine: gooseneck channel, plunger and die motion. */
export function hotChamberLayout(c: CastCtx) {
  const { p, tm } = c;
  const s = partSize(p);
  const alMm = p.shape === 'plate' ? p.a : s.w;
  const acMm = p.shape === 'plate' || p.shape === 'cylinder' ? p.cDim : s.w;
  const k = Math.min((s.round ? 74 : 34) / acMm, (s.round ? 74 : 124) / alMm);
  const al = Math.max(10, alMm * k);
  const ac = Math.max(5, acMm * k);
  const xp = 196;
  const wC = s.round ? 56 : 44;
  const yn = 214;
  const yCav = 56 + (124 - Math.min(124, al)) / 2;
  const u = tm.fillPhase;
  const ej = tm.ejectPhase;
  const solidifying = tm.solidPhase > 0;
  const stroke = ramp(u, 0.1, 1);
  const ret = smooth(ramp(ej, 0, 0.4));
  // gooseneck: channel from the shot cylinder to the nozzle tip on the sprue bush
  const xb = 412;
  const D = 34;
  const yLevel = 252 + 3 * ret;
  const yBore = 338;
  const channel = [P(xb - D / 2 + 1, 330), P(344, 330), P(332, 318), P(332, yn + 14), P(318, yn), P(xp + wC, yn)];
  const Ltot = pathLen(channel);
  const sRest = 330 - yLevel + (xb - D / 2 - 332) + 4; // channel stands full up to the bath level
  const yFace = lerp(266, 318, solidifying ? (ej > 0 ? 1 - ret : 1) : stroke);
  const nozzleU = ramp(stroke, 0.08, 0.3);
  const sMetal = ej > 0 ? lerp(Ltot, sRest, ret) : solidifying ? Ltot : lerp(sRest, Ltot, nozzleU);
  const fill = ramp(stroke, 0.3, 1);
  const slug = [P(xp, yn - 4), P(xp + wC, yn - 6.5), P(xp + wC, yn + 6.5), P(xp, yn + 4)];
  const open = (ac * (s.round ? 0.5 : 1) + (s.round ? ac * 0.5 : 0) + wC + 8) * smooth(ramp(ej, 0, 0.42));
  const push = (ac * (s.round ? 0.5 : 1) + 3) * smooth(ramp(ej, 0.45, 0.65));
  const drop = 372 * ramp(ej, 0.66, 1) ** 2; // the casting falls out of the picture
  const potL = 300;
  const potR = 486;
  const bodyPath = offsetPath(channel, 11);
  const bodyPath2 = offsetPath(channel, -11).reverse();
  const cyl = rect(xb - D / 2 - 10, 244, D + 20, 108);
  return { s, alMm, acMm, k, al, ac, xp, wC, yn, yCav, u, ej, solidifying, stroke, ret, xb, D, yLevel, yBore, channel, Ltot, sRest, yFace, nozzleU, sMetal, fill, slug, open, push, drop, potL, potR, bodyPath, bodyPath2, cyl };
}

/** Squeeze casting: die, melt height and punch. */
export function squeezeLayout(c: CastCtx) {
  const { p, tm } = c;
  const s = partSize(p);
  const k = Math.min(230 / s.w, 92 / s.h);
  const w = Math.max(40, s.w * k);
  const h = Math.max(8, s.h * k);
  const sh = p.shrinkage / 100;
  const hMelt = h / (1 - sh); // liquid column before it shrinks
  const cx = 246;
  const yF = 296;
  const yDie = yF - hMelt - 42;
  const u = tm.fillPhase;
  const solidifying = tm.solidPhase > 0;
  const ej = tm.ejectPhase;
  const pourU = ramp(u, 0.04, 0.48);
  const fV = frozen(partDims(p), tm.castSolidFrac);
  const hNow = solidifying ? lerp(hMelt, h, fV) : hMelt * pourU;
  const park = Math.min(126, yDie - 22);
  const yP = ej > 0 ? lerp(yF - h, park, smooth(ramp(ej, 0, 0.45))) : solidifying ? yF - hNow : lerp(park, yF - hMelt, smooth(ramp(u, 0.6, 1)));
  const lift = (h + 46) * smooth(ramp(ej, 0.5, 0.9));
  const xL = cx - w / 2;
  const hole = hasCore(p) ? p.holeD * k : 0;
  // the stream falls beside the core
  const xPour = (hole > 0 ? Math.min(cx - w * 0.2, cx - hole / 2 - Math.max(5, (w - hole) / 4)) : cx - w * 0.2) - 2;
  return { xPour, s, k, w, h, sh, hMelt, cx, yF, yDie, u, solidifying, ej, pourU, fV, hNow, park, yP, lift, xL, hole };
}

/** Counter-gravity casting: mould in the vacuum chamber, channel, bath levels. */
export function vacuumLayout(c: CastCtx) {
  const { p, sol, tm, out } = c;
  const s = partSize(p);
  const Dp = p.Dpour ?? 60;
  const Dr = out('Drun');
  const dHole = hasCore(p) ? p.holeD : 0;
  // a cored part stands with one wall over the runner, so the core does not block it
  const k = Math.min(dHole > 0 ? 448 / (3 * s.w + dHole) : 190 / s.w, 92 / s.h, 44 / Dp);
  const w = s.w * k;
  const h = s.h * k;
  const dp = clamp(Dp * k, 8, 44);
  const dr = clamp(Dr * k, 3, dp);
  const cx = 248;
  const hole = dHole * k;
  const cp = hole > 0 ? cx + (w + hole) / 4 : cx; // axis of the part
  const yCB = 184;
  const yCT = yCB - h;
  const yMB = 214; // mould bottom = chamber floor level of the channel entry
  const yBath0 = 300;
  const bathW = 236;
  // slow motion while the melt spreads over the cavity floor; u is the share of the real pouring time
  const u = tm.fillPhase < 0.3 ? (tm.fillPhase * 2) / 3 : 0.2 + 0.8 * ((tm.fillPhase - 0.3) / 0.7) ** 1.7;
  const solid = tm.solidPhase > 0;
  // channel and runner first, then the cavity at constant Q (volume-true level)
  const chanU = clamp(u / 0.2, 0, 1);
  const cavU = ramp(u, 0.2, 1);
  const zTop = s.h;
  const zL = fillLevel([{ z0: 0, z1: zTop, area: (z) => partArea(p, z) }], cavU);
  const yL = yCB - zL * k;
  // bath sinks by the volume drawn up (crucible as a cylinder of the drawn width)
  const Vup = (sol.Vcast / (1 - p.shrinkage / 100)) * u;
  const bathA = (Math.PI / 4) * (bathW / k) ** 2;
  const tsGate = p.Cmold * Math.pow(Dr / 4, p.nChv);
  const release = Math.min(tsGate, sol.tsCast);
  const drainU = solid ? smooth(clamp((tm.tNow - release) / (0.08 * tm.tMax), 0, 1)) : 0;
  const yBath = yBath0 + (Vup / bathA) * k - (drainU * (dp * (yMB - yBath0) + dr * (yMB - yCB))) / bathW;
  const yChan = solid ? lerp(yMB - 0.5, yBath, drainU) : lerp(yBath, yCB, chanU);
  return { s, Dp, Dr, k, w, h, hole, cp, dp, dr, cx, yCB, yCT, yMB, yBath0, bathW, u, solid, chanU, cavU, zTop, zL, yL, Vup, bathA, tsGate, release, drainU, yBath, yChan };
}

/** Slush casting: filling, dwell and inversion of the split mould about its trunnion. */
export function slushLayout(c: CastCtx) {
  const { p } = c;
  const fd = p.slushFrac;
  const fillU = ramp(c.progress, 0, 0.25);
  const dwell = ramp(c.progress, 0.25, 0.7);
  const tilt = smooth(ramp(c.progress, 0.7, 1));
  const x = Math.pow(dwell * fd, 1 / p.nChv);
  const O = P(186, 156);
  const fr = slushFrame(x, fillU, tilt);
  const outer = offsetPath(SLUSH_BORE, -18).map((q, i, a) => (i === 0 || i === a.length - 1 ? P(q.x, -84) : q));
  const cru = { x: 238, y: 274, w: 168, h: 78 };
  const lvl = fr.drained / cru.w;
  // metal on its way out: the stream is as thick as the core empties fast
  const rate = tilt > 0 && tilt < 1 ? slushFrame(x, 1, Math.max(0, tilt - 0.03)).area - fr.area : 0;
  const out = rate > 6 && fr.area > 2 ? slushOutflow(fr.lip, outer, fr.angle, cru.y + cru.h - lvl - O.y, clamp(rate / 60, 3, 11)).map((q) => ({ ...q, x: q.x + O.x, y: q.y + O.y })) : [];
  return { fd, fillU, dwell, tilt, x, O, fr, outer, cru, lvl, out };
}

/** Centrifugal casting: spinning mould, free surface and drive rollers. */
export function centrifugalLayout(c: CastCtx) {
  const { tm, tube } = c;
  const R = tube.D / 2;
  const r = tube.bore / 2;
  const k = Math.min(230 / tube.L, 210 / tube.D);
  const Rp = R * k;
  const rp = r * k;
  const Lp = tube.L * k;
  const t = 14;
  const x0 = 64;
  const yc = 168;
  const ri = boreRadius(R, r, tm.fillPhase) * k;
  const solid = tm.solidPhase > 0;
  // the metal lands under the spout and runs along the turning wall to both ends; its volume is always the poured one
  const [xi, xe] = [x0 - 6, x0 + Lp + 6];
  const xin = x0 + Math.max(8, Lp * 0.35);
  const spread = (xe - xi) * (0.1 + 1.5 * tm.fillPhase);
  const share = (x: number) => Math.max(0, 1 - ((x - xin) / spread) ** 2) ** (0.6 * (1 - tm.fillPhase));
  const mean = linspace(0, 1, 121).reduce((sum, t) => sum + share(lerp(xi, xe, t)), 0) / 121;
  const bore = (x: number) => (tm.fillPhase >= 1 ? ri : boreRadius(R, r, (tm.fillPhase * share(x)) / mean) * k);
  const fS = tm.castSolidFrac;
  const wall = Rp - ri;
  const turns = c.progress * 7;
  const xL = x0;
  const xR = x0 + Lp;
  const E = P(Math.min(xR + 66 + Math.min(70, Rp + t), 484 - Math.min(70, Rp + t)), yc);
  const kE = Math.min(1, 70 / (Rp + t));
  const Re = Rp * kE;
  const te = t * kE;
  const rie = ri * kE;
  const rr = 15;
  return { xin, bore, R, r, k, Rp, rp, Lp, t, x0, yc, ri, solid, fS, wall, turns, xL, xR, E, kE, Re, te, rie, rr };
}

/** Bow caster: path of the strand, shell, liquid pool and the cuts of the torch. */
export function continuousLayout(c: CastCtx) {
  const { p, strand } = c;
  const s = partSize(p);
  const a = p.shape === 'plate' ? Math.max(p.a, p.b) : s.w;
  const b = p.shape === 'plate' ? Math.min(p.a, p.b) : s.w;
  const half = 24;
  const kz = (2 * half) / b; // px per mm across the strand
  const path = bowPath(108, 96, 66, 150);
  const sMet = 560;
  const kl = sMet / (strand.Lmet * 1000); // px per mm along the strand
  const xTorch = 600;
  const sTorch = path.sFlat + (xTorch - path.c.x);
  const T = 1030;
  const travel = T * c.progress;
  const sHead = Math.min(4 + travel, 2000);
  const n = p.nChv;
  const shell = (q: number) => strandShell(q / kl, strand.Lmet * 1000, n);
  const side = (q: number, off: number) => {
    const f = path.at(q);
    return P(f.p.x + f.n.x * off, f.p.y + f.n.y * off);
  };
  const band = (s0: number, s1: number, o0: (q: number) => number, o1: (q: number) => number) => {
    const m = Math.max(2, Math.ceil((s1 - s0) / 6));
    const qs = Array.from({ length: m + 1 }, (_, i) => lerp(s0, s1, i / m));
    return [...qs.map((q) => side(q, o0(q))), ...qs.map((q) => side(q, o1(q))).reverse()];
  };
  // cut positions (material coordinate behind the head) and the slabs that run away faster
  const Ls = 132;
  const cuts = [1, 2].map((i) => {
    const sMat = sHead - i * Ls; // where that section is now
    const start = travel - (sTorch + i * Ls - 4);
    return { sMat, done: start > 46, cutting: start > 0 && start <= 46, u: clamp(start / 46, 0, 1) };
  });
  const yMen = 96;
  const osc = 2 * Math.sin(c.progress * TAU * 30);
  // the strand ends at the last finished cut
  const sEnd = cuts[1].done ? cuts[1].sMat : cuts[0].done ? cuts[0].sMat : sHead;
  const sPool = Math.min(sMet, sEnd);
  const liq = (q: number) => half * Math.max(0, 1 - shell(q) - mushWidth(shell(q)) * 0.8);
  return { s, a, b, half, kz, path, sMet, kl, xTorch, sTorch, T, travel, sHead, n, shell, side, band, Ls, cuts, yMen, osc, sEnd, sPool, liq };
}

/** The die set of the cold-chamber machine. */
export function dieCastDies(c: CastCtx): DieSet {
  const { p, tm } = c;
  const { s, k, al, ac, xp, yCav, ySl, D, u, shot, open, push, drop, solidifying, slug } = dieCastLayout(c);
  return { xp, yTop: 34, yBot: 318, wE: 84, wC: 84, ac, al, yCav, round: s.round, hole: hasCore(p) ? p.holeD * k : 0, yFeed: ySl + D * 0.3, slug, port: rect(xp, ySl - D / 2 - 7, 84, D + 14), open, push, drop, fill: shot.cavity, fC: tm.castSolidFrac, solidifying, travel: u * 900 };
}

/** The die set of the hot-chamber machine. */
export function hotChamberDies(c: CastCtx): DieSet {
  const { p, tm } = c;
  const { s, k, al, ac, xp, wC, yn, yCav, u, solidifying, fill, slug, open, push, drop } = hotChamberLayout(c);
  return { xp, yTop: 28, yBot: 250, wE: s.round ? 60 : 62, wC, ac, al, yCav, round: s.round, hole: hasCore(p) ? p.holeD * k : 0, yFeed: yn + 4, slug, port: slug, open, push, drop, fill, fC: tm.castSolidFrac, solidifying, travel: u * 900 };
}
