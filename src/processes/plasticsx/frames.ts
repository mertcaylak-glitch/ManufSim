/** Places and motion of the polymer and composite gallery (px of the drawings, progress p = 0..1), read by the 2D and the 3D view. */
import { arcPts, clipBelow, polygonArea, settle, type Pt } from '../../core/geometry2d';
import { clamp, lerp } from '../../core/numeric';
import { rect, rotate } from '../../core/shapes';
import { DEG, P, TAU, mod } from '../../core/tech';
import insertFlow from '../flow/liquid/insert.json';
import pottingFlow from '../flow/liquid/potting.json';
import rimFlow from '../flow/liquid/rim.json';
import transferFlow from '../flow/liquid/transfer.json';
import twinFlow from '../flow/liquid/twinMould.json';

export const ramp = (p: number, a: number, b: number) => clamp((p - a) / (b - a), 0, 1);

export const smooth = (u: number) => u * u * (3 - 2 * u);
export const sat = (p: number, a: number, b: number, c: number, d: number) => smooth(ramp(p, a, b)) * (1 - smooth(ramp(p, c, d)));

export const HULL = (off: number): Pt[] => {
  // open female mould surface, offset inwards (up) by `off`
  const pts: Pt[] = [];
  for (let i = 0; i <= 40; i++) {
    const u = -1 + i / 20;
    const x = 218 + u * (150 - off * 0.9 * Math.abs(u) ** 5);
    const y = 118 + 132 * (1 - Math.abs(u) ** 3.2) - off;
    pts.push(P(x, Math.min(y, 250 - off)));
  }
  return pts;
};

export function plungerFrame(p: number) {
  const inj = ramp(p, 0.1, 0.36); // the melt runs through sprue, runner and gates, then the cavities fill
  const back = smooth(ramp(p, 0.62, 0.78));
  const open = sat(p, 0.64, 0.76, 0.92, 1) * 62;
  const eject = sat(p, 0.74, 0.82, 0.88, 0.95) * 18;
  const cool = ramp(p, 0.36, 0.62);
  const xPl = 250; // parting line
  const y = 104;
  const stroke = 46;
  const xP = 560 - stroke * Math.min(1, inj / twinFlow.filled) + stroke * back; // plunger face
  const fill = Math.min(1, inj / twinFlow.filled);
  const cav = [rect(xPl - 22, 42, 22, 40), rect(xPl - 22, 126, 22, 40)];
  const dxM = -open;
  // upper half of the melt: sprue, runner in the fixed half, gate, cavity (scripts/sim, case twinMould)
  const feed = [P(332, 98.5), P(258, 100), P(258, 76), P(250, 76), P(250, 42), P(228, 42), P(228, 82), P(250, 82), P(250, 104), P(332, 104)];
  const under = (q: Pt) => P(q.x, 2 * y - q.y);
  const runner = [...feed.slice(0, 4), P(250, 82), P(250, 126), P(250, 132), P(258, 132), P(258, 108), P(332, 109.5)];
  const runnerDx = dxM * ramp(p, 0.64, 0.76) + eject;
  const xB = xPl + 82;
  const barrel = [P(xB, y - 10), P(xB + 22, y - 34), P(600, y - 34), P(600, y - 21), P(xB + 40, y - 21), P(xB + 22, y - 6), P(xB, y - 5)];
  const o = open / 62;
  return { inj, back, open, eject, cool, xPl, y, stroke, xP, fill, cav, dxM, feed, under, runner, runnerDx, xB, barrel, o };
}

export function insertFrame(p: number) {
  const y = 160;
  const load = smooth(ramp(p, 0.02, 0.18));
  const close = smooth(ramp(p, 0.2, 0.32));
  const run = ramp(p, 0.34, 0.58);
  const fill = clamp((run / insertFlow.filled - 0.18) / 0.82, 0, 1);
  const cool = ramp(p, 0.58, 0.76);
  const open = 1 - close + smooth(ramp(p, 0.78, 0.9));
  const ej = smooth(ramp(p, 0.9, 1));
  const xPl = 380;
  const gap = open * 110;
  const cav = [P(xPl - 70, 100), P(xPl - 6, 100), P(xPl, 106), P(xPl, 214), P(xPl - 6, 220), P(xPl - 70, 220)];
  const insX = xPl - 78 - gap;
  const sprue = [P(xPl, 152), P(xPl + 140, 154), P(xPl + 140, 166), P(xPl, 164)].map((q) => P(q.x, q.y + 34));
  const px = -gap + ej * 40;
  const insNow = p > 0.78 ? xPl - 78 + px : p < 0.2 ? lerp(insX + 70, insX, load) : insX;
  return { y, load, close, run, fill, cool, open, ej, xPl, gap, cav, insX, sprue, px, insNow };
}

export function rimFrame(p: number) {
  const run = ramp(p, 0.14, 0.5);
  const shot = Math.min(1, run / rimFlow.filled);
  const cure = smooth(ramp(p, 0.46, 0.84));
  const open = smooth(ramp(p, 0.88, 1)) * 46;
  const running = p > 0.14 && p < 0.5;
  const t = p * 420;
  const cav = [P(470, 208), P(470, 108), P(484, 94), P(662, 94), P(676, 108), P(676, 208), P(660, 208), P(660, 116), P(650, 110), P(496, 110), P(486, 116), P(486, 208)];
  const runner = [P(398, 204), P(470, 204), P(470, 186), P(486, 186), P(486, 216), P(398, 216)];
  const space = [P(398, 204), P(470, 204), ...cav.slice(1, 11), P(486, 216), P(398, 216)];
  const pumpA = P(104, 190);
  const pumpB = P(252, 190);
  const head = P(392, 208);
  const pathA = [P(104, 126), P(104, 190), P(104, 208), P(378, 208)];
  const pathB = [P(252, 126), P(252, 250), P(392, 250), P(392, 222)];
  return { run, shot, cure, open, running, t, cav, runner, space, pumpA, pumpB, head, pathA, pathB };
}

export function injBlowFrame(p: number) {
  const cyc = 2;
  const q = Math.min(cyc - 1e-6, p * cyc);
  const k = Math.floor(q);
  const u = q - k;
  const index = smooth(ramp(u, 0.8, 1));
  const work = ramp(u, 0.08, 0.5);
  const close = 1 - smooth(ramp(u, 0.6, 0.78)) + 0;
  const closing = smooth(ramp(u, 0, 0.08));
  const gap = (1 - Math.min(closing, close)) * 26;
  const X = [136, 360, 584];
  const top = 62;
  const neckH = 24;
  const Lp = 122; // preform body length
  const rc = 9; // core rod
  const tp = 8; // preform wall
  const bottle = (blow: number) => {
    // outer radius along the body; wall from constant cross-section area (plane hoop stretch)
    const n = 22;
    const out: Pt[] = [];
    const inn: Pt[] = [];
    const L = Lp + 12 * blow;
    for (let i = 0; i <= n; i++) {
      const s = i / n;
      const y = top + neckH + s * L;
      const full = s < 0.14 ? lerp(17, 44, smooth(s / 0.14)) : s > 0.94 ? lerp(44, 37, (s - 0.94) / 0.06) : 44;
      const ro = lerp(rc + tp, full, blow);
      const ri = Math.sqrt(Math.max(0, ro * ro - (((rc + tp) ** 2 - rc ** 2) * Lp) / L));
      out.push(P(ro, y));
      inn.push(P(ri, y));
    }
    const yB = top + neckH + L;
    const tb = lerp(tp, 3.2, blow);
    return { out, inn, yB, tb };
  };
  const dx = index * 224;
  const blowU = smooth(work);
  const strip = smooth(ramp(u, 0.3, 0.62)) * 120;
  const pre = bottle(0);
  const bot = bottle(1);
  const f = u < 0.5 ? ramp(u, 0.1, 0.36) : 1;
  return { cyc, q, k, u, index, work, close, closing, gap, X, top, neckH, Lp, rc, tp, bottle, dx, blowU, strip, pre, bot, f };
}

export function rotoFrame(p: number) {
  const c = P(270, 158);
  const heat = ramp(p, 0.08, 0.56);
  const cool = ramp(p, 0.6, 0.9);
  const ang = p < 0.92 ? p * 7 * 360 : 0.92 * 7 * 360;
  const a = 96;
  const b = 58;
  const w = 7;
  const oct = (x: number, y: number, k: number) => [P(-x + k, -y), P(x - k, -y), P(x, -y + k), P(x, y - k), P(x - k, y), P(-x + k, y), P(-x, y - k), P(-x, -y + k)].map((q) => P(c.x + q.x, c.y + q.y));
  const outer = oct(a + w, b + w, 24);
  const inner = oct(a, b, 20);
  const A0 = polygonArea(inner) * 0.2;
  const tF = 7.2; // final wall: perimeter × t = powder area (solid fraction included)
  const t = tF * Math.sqrt(clamp(heat * 1.15 - 0.15, 0, 1));
  const lin = oct(a - t, b - t, 20 - t * 0.6);
  const wallA = polygonArea(inner) - polygonArea(lin);
  const wallF = polygonArea(inner) - polygonArea(oct(a - tF, b - tF, 20 - tF * 0.6));
  const powder = A0 * Math.max(0, 1 - wallA / wallF);
  const rot = (pts: Pt[]) => rotate(pts, c, ang * DEG);
  const pool = powder > 4 ? settle(rot(lin), powder).pts : [];
  const T = p < 0.08 ? 25 : p < 0.6 ? lerp(25, 205, 1 - (1 - ramp(p, 0.08, 0.6)) ** 1.5) : lerp(205, 50, ramp(p, 0.6, 1) ** 0.8);
  const inOven = p >= 0.06 && cool <= 0;
  const oven = smooth(ramp(p, 0.03, 0.09)) * (1 - smooth(ramp(p, 0.56, 0.62))); // the mould comes into the oven and leaves it
  return { c, heat, cool, ang, a, b, w, oct, outer, inner, A0, tF, t, lin, wallA, wallF, powder, rot, pool, T, inOven, oven };
}

export function tubeFrame(p: number) {
  const cy = 150;
  const t = p * 420;
  const xL = 300; // die lips
  const ro = 34;
  const ri = 22;
  const rl = 29; // interface of the two layers at the lips
  const xF = xL + 20 + t; // tube front
  const rT = 40; // sized radius
  const draw = (x: number) => smooth(clamp((x - xL) / 60, 0, 1));
  const oR = (x: number) => lerp(ro, rT, draw(x));
  const A = ro * ro - ri * ri;
  const iR = (x: number) => Math.sqrt(oR(x) ** 2 - A * lerp(1, 0.86, draw(x)));
  const mR = (x: number) => Math.sqrt(iR(x) ** 2 + (oR(x) ** 2 - iR(x) ** 2) * ((rl * rl - ri * ri) / A));
  return { cy, t, xL, ro, ri, rl, xF, rT, draw, oR, A, iR, mR };
}

export function transferFrame(p: number) {
  const c = 330;
  const run = ramp(p, 0.14, 0.56);
  const push = Math.min(1, run / transferFlow.filled);
  const cure = ramp(p, 0.56, 0.8);
  const open = smooth(ramp(p, 0.82, 0.94));
  const potW = 132;
  const potBot = 128;
  const h0 = 66;
  const cavA = 78 * 46 * 2 - 2 * 14 * 46;
  const runA = 10 * 62 + 6 * 200;
  const hEnd = h0 - (cavA + runA) / potW; // volume constancy in the pot
  const h = lerp(h0, hEnd, push);
  const moved = (h0 - h) * potW;
  const cavU = clamp((moved - runA) / cavA, 0, 1);
  const yPl = potBot - h;
  const yRam = p < 0.14 ? potBot - lerp(99, 79, ramp(p, 0, 0.06)) + (79 - h0) * smooth(ramp(p, 0.06, 0.14)) : yPl;
  const lift = open * 30;
  const drop = open * 34;
  const cavs = [-1, 1].map((s) => rect(s < 0 ? c - 152 : c + 74, 196, 78, 46));
  const pins = [-1, 1].map((s) => rect(s < 0 ? c - 120 : c + 106, 196, 14, 46));
  const half = [P(0, 128), P(5, 128), P(5, 190), P(100, 190), P(100, 196), P(152, 196), P(152, 242), P(74, 242), P(74, 196), P(0, 196)];
  const at = (s: 1 | -1) => (q: Pt) => P(c + s * q.x, q.y);
  return { c, run, push, cure, open, potW, potBot, h0, cavA, runA, hEnd, h, moved, cavU, yPl, yRam, lift, drop, cavs, pins, half, at };
}

export function calenderFrame(p: number) {
  const R = 36;
  const g1 = 13;
  const g2 = 8;
  const g3 = 4.6;
  const x2 = 196;
  const c1 = P(x2 - 2 * R - g1, 74);
  const c2 = P(x2, 74);
  const c3 = P(x2, 74 + 2 * R + g2);
  const c4 = P(x2, c3.y + 2 * R + g3);
  const yOut = c4.y + R + g3 / 2;
  const v = p * 620; // exit sheet travel
  const wrap2 = arcPts(c2.x, c2.y, R + g2 / 2, Math.PI, Math.PI / 2, 14);
  const wrap3 = arcPts(c3.x, c3.y, R + g2 / 2, -Math.PI / 2, Math.PI / 2, 22);
  const wrap4 = arcPts(c4.x, c4.y, R + g3 / 2, -Math.PI / 2, (-3 * Math.PI) / 2, 22);
  const xW = 660;
  const rW = Math.sqrt(16 * 16 + (v * g3) / Math.PI); // wound roll grows with the web area
  const yW = yOut - rW;
  const out = [P(c4.x, yOut), P(xW, yOut)];
  return { R, g1, g2, g3, x2, c1, c2, c3, c4, yOut, v, wrap2, wrap3, wrap4, xW, rW, yW, out };
}

export function pottingFrame(p: number) {
  const run = ramp(p, 0.06, 0.48);
  const pour = Math.min(1, run / pottingFlow.filled);
  const degas = ramp(p, 0.59, 0.76);
  const cure = smooth(ramp(p, 0.78, 1));
  const bell = smooth(ramp(p, 0.5, 0.59)) - smooth(ramp(p, 0.77, 0.87)); // vacuum bell comes down and goes up
  const ladle = -78 * (1 - smooth(ramp(p, 0, 0.055)) + smooth(ramp(p, 0.46, 0.52)));
  const x0 = 200;
  const x1 = 500;
  const yB = 264;
  const yT = 96;
  const core = [P(270, 232), P(270, 138), P(290, 138), P(290, 152), P(410, 152), P(410, 138), P(430, 138), P(430, 232), P(410, 232), P(410, 218), P(290, 218), P(290, 232)];
  const A = (x1 - x0) * 148;
  const solidA = polygonArea(core);
  // level by volume: the component displaces resin
  let lvl = yB;
  let lo = yT;
  let hi = yB;
  for (let i = 0; i < 26; i++) {
    const m = (lo + hi) / 2;
    const free = (yB - m) * (x1 - x0) - polygonArea(clipBelow(core, m));
    if (free > (A - solidA) * pour) lo = m;
    else hi = m;
  }
  lvl = (lo + hi) / 2;
  const calm = smooth(ramp(p, 0.48, 0.54)); // the last ripples die away
  return { run, pour, degas, cure, bell, ladle, x0, x1, yB, yT, core, A, solidA, lvl, lo, hi, calm };
}

export function spinningFrame(p: number) {
  const t = p * 60;
  const cx = 190;
  const yS = 92;
  const yF = 190; // freeze line
  const yG = 268;
  const n = 7;
  const vRatio = 18;
  // velocity grows to the take-up speed at the freeze line, d ∝ 1/√v
  const vel = (y: number) => (y >= yF ? 1 : lerp(1 / vRatio, 1, smooth(clamp((y - yS) / (yF - yS), 0, 1)) ** 1.6));
  const dia = (y: number) => 7 / Math.sqrt(vel(y) * vRatio);
  const ys = Array.from({ length: 24 }, (_, i) => yS + ((yG - yS) * i) / 23);
  const gA = P(cx + 24, yG);
  const gB = P(430, 150);
  const v1 = t * 22;
  const DR = 3;
  const path1 = [P(cx, yG - 10), ...arcPts(gA.x, gA.y, 24, Math.PI, Math.PI / 2, 8), P(330, yG + 24), ...arcPts(340, yG, 24, Math.PI / 2, -0.9, 10), ...arcPts(gB.x, gB.y, 24, Math.PI + 0.5, TAU + 0.3, 12)];
  const bob = P(612, 196);
  const rB = Math.sqrt(18 * 18 + v1 * DR * 0.9 * 1.1);
  return { t, cx, yS, yF, yG, n, vRatio, vel, dia, ys, gA, gB, v1, DR, path1, bob, rB };
}

export function smcFrame(p: number) {
  const v = p * 640;
  const y0 = 214;
  const xE = 640;
  const deg = (s: number, r: number) => s / r / DEG;
  const rU = Math.sqrt(38 ** 2 - (v * 2.4) / Math.PI);
  const rU2 = Math.sqrt(34 ** 2 - (v * 2.4) / Math.PI);
  const tS = 13;
  const rW = Math.sqrt(16 ** 2 + (v * 5) / Math.PI);
  const compX = [452, 496, 540, 584];
  const thick = (x: number) => lerp(24, tS, ramp(x, 440, 590));
  return { v, y0, xE, deg, rU, rU2, tS, rW, compX, thick };
}

export function layupFrame(p: number) {
  const plies = 4;
  const q = clamp((p - 0.1) / 0.8, 0, 1) * plies;
  const k = Math.min(plies - 1, Math.floor(q));
  const u = p < 0.1 ? 0 : p >= 0.9 ? 1 : q - k;
  const tp = 5.5;
  const lay = ramp(u, 0, 0.4);
  const rollU = ramp(u, 0.45, 1);
  const base = 2.5;
  const total = base + (k + (u >= 1 ? 1 : 1)) * tp;
  const sx = 600;
  const sy = 196;
  const t = p * 22;
  const gunX = sx + 40 * Math.sin(p * TAU * 3);
  return { plies, q, k, u, tp, lay, rollU, base, total, sx, sy, t, gunX };
}

export function bagFrame(p: number) {
  const vac = smooth(ramp(p, 0.1, 0.3));
  const auto = smooth(ramp(p, 0.3, 0.46));
  const hold = ramp(p, 0.46, 0.82);
  const x0 = 130;
  const x1 = 500;
  const yT = 232;
  const n = 8;
  const vf0 = 0.5;
  const vf1 = 0.62;
  const cons = clamp(0.35 * vac + 0.65 * smooth(ramp(p, 0.34, 0.66)), 0, 1);
  const vf = lerp(vf0, vf1, cons);
  const t0 = 8.6;
  const t = (t0 * vf0) / vf; // fibre volume is constant, resin bleeds out
  const H = n * t;
  const bleed = 1 - (H - n * t0 * vf0) / (n * t0 * (1 - vf0));
  const loose = (1 - vac) * 34;
  const yL = yT - H;
  const bag: Pt[] = [P(x0 - 64, yT), P(x0 - 40, yT - 4 - loose * 0.4), ...Array.from({ length: 21 }, (_, i) => {
    const u = i / 20;
    return P(lerp(x0 - 8, x1 + 8, u), yL - 14 - loose * (0.75 + 0.25 * Math.sin(u * 19)) * Math.sin(Math.PI * clamp(u * 1.06 - 0.03, 0.02, 0.98)) ** 0.5);
  }), P(x1 + 40, yT - 4 - loose * 0.4), P(x1 + 64, yT)];
  const T = p < 0.3 ? 25 : p < 0.5 ? lerp(25, 177, ramp(p, 0.3, 0.5)) : p < 0.82 ? 177 : lerp(177, 40, ramp(p, 0.82, 1));
  const pArrow = 12 + 14 * vac + 34 * auto;
  const pc = (u: number) => 0.1 * smooth(ramp(u, 0.1, 0.3)) + 0.6 * smooth(ramp(u, 0.3, 0.46));
  return { vac, auto, hold, x0, x1, yT, n, vf0, vf1, cons, vf, t0, t, H, bleed, loose, yL, bag, T, pArrow, pc };
}

export function windingFrame(p: number) {
  const cy = 186;
  const R = 62;
  const x0 = 130;
  const x1 = 600;
  const L = x1 - x0;
  const turnsPerPass = 2.35;
  const passes = 12 * p;
  const th = passes * turnsPerPass * TAU;
  const carr = (q: number) => {
    const m = mod(q, 2);
    const s = m < 1 ? m : 2 - m;
    return x0 + L * (s < 0.04 ? (s * s) / 0.08 : s > 0.96 ? 1 - ((1 - s) * (1 - s)) / 0.08 : s);
  };
  const alpha = Math.atan((TAU * R * turnsPerPass) / L) / DEG;
  const xc = carr(passes);
  const dir = mod(passes, 2) < 1 ? 1 : -1;
  return { cy, R, x0, x1, L, turnsPerPass, passes, th, carr, alpha, xc, dir };
}

export function pultrusionFrame(p: number) {
  const y = 150;
  const v = p * 420;
  const deg = (s: number, r: number) => s / r / DEG;
  const t = 9; // half thickness of the profile
  const x0 = 330;
  const x1 = 486;
  const rov = [-3, -2, -1, 0, 1, 2, 3];
  const yd = 196;
  const cureAt = (x: number) => 1 / (1 + Math.exp(-(x - 404) / 13));
  const cutPeriod = 150;
  const cyc = mod(v, cutPeriod);
  const sawing = cyc > 96;
  const xSaw = sawing ? 672 + (cyc - 96) : lerp(726, 672, smooth(clamp(cyc / 60, 0, 1)));
  const xEnd = 672 + cyc + (sawing ? 0 : 54);
  const st = 44;
  const pullerX = (base: number, ph: number) => {
    const u = mod(v / st / 2 + ph, 1);
    return base + (u < 0.5 ? u * 2 * st : (1 - smooth((u - 0.5) * 2)) * st);
  };
  return { y, v, deg, t, x0, x1, rov, yd, cureAt, cutPeriod, cyc, sawing, xSaw, xEnd, st, pullerX };
}
