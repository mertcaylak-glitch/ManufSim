/**
 * What the polymer drawings show at a moment (pure): the solved values and the places of machine, tool and material on the
 * sheet (px). The 2D drawing and the 3D scene both read these frames.
 */
import type { Pt } from '../../core/geometry2d';
import { DEG, clamp, lerp } from '../../core/numeric';
import { num } from '../../core/values';
import { P } from '../../core/tech';
import type { Values } from '../../core/types';
import type { Material, PolymerData } from '../../materials/materials';
import { BLOW, blowFrame, blowTimeline, bottleProfile, compFrame, filmBubble, frozenSkin, injectionTimeline, thermoFrame, traySize, wallModel, wallTime } from './scene';

export const W = 760;
const DEFAULT_POLY: PolymerData = { Tg: 100, alphaTh: 0.1, etaRef: 200, powerIndex: 0.5, Tproc: 220, Teject: 80, cte: 80, kind: 'thermoplastic_amorphous' };
export const polyOf = (m: Material): PolymerData => m.polymer ?? DEFAULT_POLY;
export const smooth = (u: number) => u * u * (3 - 2 * u);

export function injectionFrame(v: Values, m: Material, p: number) {
  const pd = polyOf(m);
  const A = num(v, 'AprojMold');
  const pInj = num(v, 'pInj');
  const s = num(v, 'sWall');
  const tCool = (0.18 * s * s) / pd.alphaTh;
  const tCycle = tCool + 4;
  const F = pInj * A * 100;
  const tl = injectionTimeline(tCool);
  const fInj = tl.u(p, 'inject');
  const uPack = tl.u(p, 'pack');
  const uCool = tl.u(p, 'cool');
  const uOpen = tl.e(p, 'open');
  const uEj = tl.u(p, 'eject');
  // real time: 1.5 s fill, t_cool for packing and cooling, 1.25 s each to open and eject
  const holdU = (p - tl.start('pack')) / Math.max(1e-6, tl.end('cool') - tl.start('pack'));
  const tHold = clamp(holdU, 0, 1) * tCool;
  const tNow = fInj < 1 ? 1.5 * fInj : holdU <= 1 ? 1.5 + tHold : 1.5 + tCool + 1.25 * tl.u(p, 'open') + 1.25 * uEj;
  const wm = wallModel(pd, m.Tm);
  const Fo = fInj < 1 ? 0 : (pd.alphaTh * tHold) / (s * s);
  const skin = frozenSkin(wm, Fo);
  const pc = (t: number) => {
    if (t <= 1.5) return 0.32 * pInj * (t / 1.5) ** 2;
    const th = t - 1.5;
    const tp = 0.1 / (0.1 + 0.45 * (tCool / (tCool + 4))) * tCool;
    if (th <= tp) return pInj * lerp(0.32, 1, smooth(th / Math.max(1e-6, tp)));
    if (th <= tCool) {
      const gate = 0.3 * tCool;
      if (th <= gate) return pInj;
      return pInj * Math.exp(-(th - gate) / (0.16 * tCool)) * (1 - (th - gate) / (tCool - gate + 1e-9)) ** 0.5;
    }
    return 0;
  };

  const t = traySize(A, s);
  const { hc, w, d } = t;
  const y0 = hc + 66;
  const xPl = 268;
  const xFix = xPl + d + 30;
  const xNoz = xFix + 12;
  const xb0 = xNoz + 26;
  const xDrive = 664;
  const R = t.R;
  const open = uOpen * (d + (xNoz - (xPl + d)) + 10);
  const ejMax = d - w + 4;
  const ejPush = clamp(uEj / 0.45, 0, 1) * ejMax;
  const fall = uEj > 0.5 ? ((uEj - 0.5) / 0.5) ** 2 * 170 : 0;
  const shot = fInj < 1 ? fInj : 1;
  const cushion = 5;
  const xTipFwd = xb0 + cushion;
  const recover = smooth(clamp(uCool / 0.7, 0, 1));
  const xTip = xTipFwd + t.stroke * (1 - shot) - t.stroke * 0.04 * smooth(uPack) + t.stroke * 1.04 * recover - (uPack > 0 || uCool > 0 ? 0 : 0);
  const xTipAdj = Math.max(xTipFwd - t.stroke * 0.04, xTip);
  const turns = recover * 6;
  const hM = hc + 30;
  const top = y0 - hM;
  const bot = y0 + hM;
  const xMP = 166 - open;
  const xm = -open;
  const xWin = xMP + 24;
  const coreFace = xPl + d - w + xm;
  const yPins = [y0 - (hc - w) * 0.55, y0 + (hc - w) * 0.55];
  const winW = 12 + ejMax;
  const solidAll = p >= tl.end('cool') - 1e-9;
  const partDx = xm + ejPush;
  return { pd, A, pInj, s, tCool, tCycle, F, tl, fInj, uPack, uCool, uOpen, uEj, holdU, tHold, tNow, wm, Fo, skin, pc, t, hc, w, d, y0, xPl, xFix, xNoz, xb0, xDrive, R, open, ejMax, ejPush, fall, shot, cushion, xTipFwd, recover, xTip, xTipAdj, turns, hM, top, bot, xMP, xm, xWin, coreFace, yPins, winW, solidAll, partDx };
}

export function blowSetup(v: Values, m: Material, p: number) {
  const pd = polyOf(m);
  const A = num(v, 'AprojMold');
  const pb = num(v, 'pBlow');
  const s = num(v, 'sWall');
  const F = pb * A * 100;
  const tCool = wallTime('blow_molding', s, pd.alphaTh);
  const Rb = clamp(36 + Math.sqrt(A) * 2.1, 44, 86);
  const wp = 6;
  const { H, Rp } = BLOW;
  const cx = 224;
  const yT = 62;
  const yDie = 44;
  const uExt = blowTimeline.u(p, 'extrude');
  const uClose = blowTimeline.e(p, 'close');
  const uBlow = blowTimeline.e(p, 'blow');
  const uCool = blowTimeline.u(p, 'cool');
  const uOpen = blowTimeline.e(p, 'open');
  const G = Rb + 34;
  const gap = (1 - uClose) * G + uOpen * G;
  const cav = bottleProfile(Rb, wp);
  const silhouette = 2 * cav.slice(1).reduce((a, q, i) => a + ((q.x + cav[i].x) / 2) * (q.y - cav[i].y), 0);
  const k = Math.sqrt(silhouette / (A * 100));
  const enlarge = wp / (s * k);
  const yPocket = H + 8;
  return { pd, A, pb, s, F, tCool, Rb, wp, H, Rp, cx, yT, yDie, uExt, uClose, uBlow, uCool, uOpen, G, gap, cav, silhouette, k, enlarge, yPocket };
}

export function thermoSetup(v: Values, m: Material, p: number) {
  const pd = polyOf(m);
  const A = num(v, 'AprojMold');
  const dp = num(v, 'pVac');
  const s = num(v, 'sWall');
  const F = dp * A * 100;
  const tCool = wallTime('thermoforming', s, pd.alphaTh);
  const a = clamp(70 + Math.sqrt(A) * 4.2, 80, 170);
  const aMm = (Math.sqrt(A) * 10) / 2;
  const k = a / aMm;
  const t0 = clamp(s * k, 2.4, 12);
  const enlarge = t0 / (s * k);
  const f = thermoFrame(a, t0, p);
  const cx = 380;
  const y0 = 104;
  const H = f.H;
  const R = (q: Pt, sg: number) => P(cx + sg * q.x, y0 + q.y);
  const lowR = f.lower.map((q) => R(q, 1));
  const upR = f.upper.map((q) => R(q, 1));
  const lowL = f.lower.map((q) => R(q, -1)).reverse();
  const upL = f.upper.map((q) => R(q, -1)).reverse();
  const fl = 52;
  const lower = [P(cx - a - fl, y0), ...lowL.slice(0, -1), ...lowR, P(cx + a + fl, y0)];
  // where the sheet already lies on the side wall it bends over the rim edge
  const bend = f.upper[f.upper.length - 1].y > -t0 + 0.5;
  const upper = [P(cx - a - fl, y0 - t0), ...(bend ? [P(cx - a, y0 - t0)] : []), ...upL.slice(0, -1), ...upR, ...(bend ? [P(cx + a, y0 - t0)] : []), P(cx + a + fl, y0 - t0)];
  return { pd, A, dp, s, F, tCool, a, aMm, k, t0, enlarge, f, cx, y0, H, R, lowR, upR, lowL, upL, fl, lower, bend, upper };
}

export function extruderSolve(v: Values, pd: PolymerData) {
  const D = num(v, 'Dscrew') / 1000;
  const L = num(v, 'Lscrew') / 1000;
  const H = num(v, 'Hchan') / 1000;
  const th = num(v, 'thetaHelix') * DEG;
  const N = num(v, 'Nscrew') / 60;
  const dp = num(v, 'pDieExt');
  const Qd = 0.5 * Math.PI * Math.PI * D * D * N * H * Math.sin(th) * Math.cos(th) * 1e6;
  const kP = ((Math.PI * D * H ** 3 * Math.sin(th) ** 2) / (12 * pd.etaRef * L)) * 1e12;
  return { Qd, kP, dp, Qp: kP * dp, Q: Math.max(0, Qd - kP * dp), Vb: Math.PI * D * N * Math.cos(th) * 1000 };
}


export function extruderFrame(v: Values, m: Material, p: number) {
  const pd = polyOf(m);
  const e = extruderSolve(v, pd);
  const D = num(v, 'Dscrew');
  const Hc = num(v, 'Hchan');
  const th = num(v, 'thetaHelix') * DEG;
  const N = num(v, 'Nscrew');
  const B = num(v, 'dieSwell');
  const y0 = 92;
  const R = 26;
  const k = (2 * R) / D;
  const xb0 = 66;
  const xb1 = 556;
  const time = 8 * p;
  const turns = (N / 60) * time;
  const pitch = 2 * Math.PI * R * Math.tan(th);
  const hPx = clamp(Hc * k, 1.6, R * 0.5);
  const r1 = R - hPx;
  const r0 = Math.max(R * 0.36, R - 3 * hPx);
  const rd = R * 0.4;
  const xDie = 640;
  const dieMm = (2 * rd) / k;
  const extMm = dieMm * B;
  const vExt = (e.Q * 1000) / ((Math.PI * extMm * extMm) / 4);
  const zoneX = [xb0, 236, 396, xb1];
  const re = rd * B;
  const xSw = xDie + rd * 2.2;
  const pxs = vExt * k;
  return { pd, e, D, Hc, th, N, B, y0, R, k, xb0, xb1, time, turns, pitch, hPx, r1, r0, rd, xDie, dieMm, extMm, vExt, zoneX, re, xSw, pxs };
}

export function filmFrame(v: Values, p: number) {
  const Dd = num(v, 'DdieFilm');
  const td = num(v, 'tDieFilm');
  const BUR = num(v, 'BUR');
  const DDR = num(v, 'DDR');
  const tf = td / (BUR * DDR);
  const cx = 206;
  const yDie = 352;
  const Z = 282;
  const zf = 122;
  const Rd = clamp(136 / BUR, 8, 44);
  const k = Rd / (Dd / 2);
  const b = filmBubble(Rd, BUR, DDR, Z, zf);
  const tdPx = 5;
  const nipHalf = 15;
  const zc = Z - 70;
  const r = (z: number) => (z < zc ? b.r(z) : lerp(b.r(zc), 0.9, smooth((z - zc) / 70)));
  const tt = (z: number) => Math.max(0.6, tdPx * b.t(z));
  const tau0 = p * b.T;
  const period = b.T / 7;
  const yN = yDie - Z - 4;
  const ang = (p * b.T * DDR) / nipHalf;
  const yW = yN - 30;
  const wound = p * b.T * DDR * 2 * tt(Z);
  const rw = Math.sqrt(18 * 18 + wound / Math.PI);
  const cW = P(430, 300);
  const zE = b.at(tau0);
  return { Dd, td, BUR, DDR, tf, cx, yDie, Z, zf, Rd, k, b, tdPx, nipHalf, zc, r, tt, tau0, period, yN, ang, yW, wound, rw, cW, zE };
}

export function compSetup(v: Values, m: Material, p: number) {
  const pd = polyOf(m);
  const A = num(v, 'AprojMold');
  const pc = num(v, 'pComp');
  const s = num(v, 'sWall');
  const F = pc * A * 100;
  const tHeat = wallTime('compression_molding', s, pd.alphaTh);
  const tCure = num(v, 'tCure');
  const f = compFrame(p, s);
  const tNow = f.cure * (tHeat + tCure);
  const c = f.geo;
  const cx = 236;
  const yF = 300;
  const k = c.Rc / Math.sqrt((A * 100) / Math.PI);
  const yLand = yF - c.gb - c.hr;
  const ej = f.eject * (c.gb + c.hr + 14);
  const solid = smooth(f.cure);
  const gP = f.punch;
  const yBoss = yF - gP;
  const yStep = yBoss - c.hr;
  return { pd, A, pc, s, F, tHeat, tCure, tNow, f, c, cx, yF, k, yLand, ej, solid, gP, yBoss, yStep };
}

export function shearFrame(v: Values, m: Material, p: number) {
  const pd = polyOf(m);
  const vp = num(v, 'vPlate');
  const yg = num(v, 'yGap');
  const gd = vp / yg;
  const eta = (q: number) => pd.etaRef * Math.pow(q / 1000, pd.powerIndex - 1);
  const tau = eta(gd) * gd;
  const gam = 1.4 * p;
  const tMs = (gam / gd) * 1000;
  const x0 = 112;
  const x1 = 552;
  const yTop = 50;
  const yBot = 160;
  const h = yBot - yTop;
  const slide = gam * h;
  return { pd, vp, yg, gd, eta, tau, gam, tMs, x0, x1, yTop, yBot, h, slide };
}

export function compositeFrame(v: Values, m: Material, p: number) {
  const Vf = num(v, 'Vf');
  const Ef = num(v, 'Ef');
  const Em = m.E;
  const EL = Vf * Ef + (1 - Vf) * Em;
  const ET = 1 / (Vf / Ef + (1 - Vf) / Em);
  const sMax = 0.005 * ET * 1000; // MPa: transverse strain 0.5 %
  const sig = sMax * p;
  const eL = sig / (EL * 1000);
  const eT = sig / (ET * 1000);
  const X = 30;
  return { Vf, Ef, Em, EL, ET, sMax, sig, eL, eT, X };
}

/** Parison or bottle once the mould closes: wall (r, y below the mould top) and the half width of the pinched tail. */
export function blowPart({ Rb, Rp, wp, gap, uBlow }: ReturnType<typeof blowSetup>) {
  const c = uBlow > 0 ? 1 : clamp(1 - gap / Rp, 0, 1);
  const f0 = blowFrame(Rb, wp, uBlow);
  const straight = (q: Pt, i: number, inner: boolean) => P(lerp(inner ? Rp - wp : Rp, q.x, c), lerp(f0.outer[i].y, q.y, 1));
  const outer = uBlow > 0 ? f0.outer : f0.outer.map((q, i) => straight(q, i, false));
  const innerR = uBlow > 0 ? f0.inner : f0.inner.map((q, i) => straight(q, i, true));
  return { c, outer, inner: innerR, tailW: lerp(Rp, wp, c) };
}

/** Loader of the compression mould: it slides the charge in above the land, then the charge drops onto the cavity floor. */
export function compLoad({ c, f, cx }: ReturnType<typeof compSetup>) {
  const lift0 = c.gb + c.hr + 10;
  const lift = lift0 * (1 - clamp((f.load - 0.6) / 0.3, 0, 1) ** 2);
  const away = cx + c.r0 + 40;
  const dx = -(1 - smooth(clamp(f.load / 0.6, 0, 1))) * away;
  return { lift0, lift, away, dx };
}
