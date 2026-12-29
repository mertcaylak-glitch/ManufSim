/** Places and motion of the casting gallery (px of the drawings, progress p = 0..1), read by the 2D and the 3D view. */
import { arcPts, clipBelow, offsetPath, polygonArea, settle, type Pt } from '../../core/geometry2d';
import { clamp, lerp } from '../../core/numeric';
import { rect, rotate } from '../../core/shapes';
import { DEG, P, TAU, along, partial, pathLen } from '../../core/tech';
import { casting } from '../casting/frozen';
import { runSection } from '../casting/section';
import { liquidAt, topOf } from '../flow/liquid';
import flasklessFlow from '../flow/liquid/flaskless.json';
import plasterFlow from '../flow/liquid/plaster.json';
import rotorFlow from '../flow/liquid/rotor.json';
import wheelFlow from '../flow/liquid/wheel.json';

export const ramp = (p: number, a: number, b: number) => clamp((p - a) / (b - a), 0, 1);
export const smooth = (u: number) => u * u * (3 - 2 * u);

export function shellMoldingFrame(p: number) {
  const c = P(200, 166);
  const w = 190;
  const h = 170;
  // φ: 0 = pattern on top (sand at the bottom), 180° = inverted: sand lies on the hot pattern
  const phi = 180 * smooth(ramp(p, 0.1, 0.26)) - 180 * smooth(ramp(p, 0.5, 0.64));
  const cure = ramp(p, 0.2, 0.52);
  const post = ramp(p, 0.5, 0.64);
  const d = 11 * Math.sqrt(cure);
  const yP = c.y - h / 2;
  const prof = [P(c.x - w / 2, yP + 12), P(c.x - 48, yP + 12), P(c.x - 42, yP + 38), P(c.x + 42, yP + 38), P(c.x + 48, yP + 12), P(c.x + w / 2, yP + 12)];
  const cavity = [...prof, P(c.x + w / 2, c.y + h / 2), P(c.x - w / 2, c.y + h / 2)];
  const inner = d > 0.3 ? [...offsetPath(prof, -d).map((q, i, a) => (i === 0 || i === a.length - 1 ? P(prof[i].x, q.y) : q)), P(c.x + w / 2, c.y + h / 2), P(c.x - w / 2, c.y + h / 2)] : cavity;
  const rot = (pts: Pt[]) => rotate(pts, c, phi * DEG);
  const sand0 = polygonArea(cavity) * 0.52;
  const shellA = polygonArea(cavity) - polygonArea(inner);
  const sand = settle(rot(inner), sand0 - shellA);
  const lift = smooth(ramp(p, 0.66, 0.74)) * 34;
  const up = (pts: Pt[]) => pts.map((q) => P(q.x, q.y - lift));
  const shellPoly = [...prof, ...offsetPath(prof, -d).map((q, i, a) => (i === 0 || i === a.length - 1 ? P(prof[i].x, q.y) : q)).reverse()];
  const pattern = [P(c.x - w / 2 - 8, yP - 4), ...[P(c.x - w / 2 - 8, yP + 12), ...prof, P(c.x + w / 2 + 8, yP + 12)], P(c.x + w / 2 + 8, yP - 4)];
  // assembled shell mould (two shells, flask with steel shot)
  const ax = 560;
  const ay = 176;
  const show = smooth(ramp(p, 0.73, 0.79));
  const fillU = ramp(p, 0.8, 0.9);
  const sol = ramp(p, 0.9, 0.99);
  const cold = ramp(p, 0.97, 1);
  const cav = [P(ax - 4, 92), P(ax - 4, 150), P(ax - 46, 150), P(ax - 46, 206), P(ax + 46, 206), P(ax + 46, 150), P(ax + 6, 150), P(ax + 6, 92)];
  const m = runSection(cav, { x: ax + 1 }, fillU);
  const c1 = casting('shell', () => ({ x0: ax - 92, y0: 92, w: 184, h: 150, metal: [cav], air: [rect(ax - 6, 86, 14, 6)], shrink: 0.04 }));
  const shellOut = [P(ax - 15, 86), P(ax - 15, 138), P(ax - 58, 138), P(ax - 58, 218), P(ax + 58, 218), P(ax + 58, 138), P(ax + 17, 138), P(ax + 17, 86)];
  return { c, w, h, phi, cure, post, d, yP, prof, cavity, inner, rot, sand0, shellA, sand, lift, up, shellPoly, pattern, ax, ay, show, fillU, sol, cold, cav, m, c1, shellOut };
}

export function ceramicMoldFrame(p: number) {
  const x0 = 60;
  const w = 220;
  const yB = 236;
  const pat = [P(x0 + 12, yB), P(x0 + 58, yB), P(x0 + 64, yB - 44), P(x0 + 92, yB - 44), P(x0 + 98, yB - 78), P(x0 + 122, yB - 78), P(x0 + 128, yB - 44), P(x0 + 156, yB - 44), P(x0 + 162, yB), P(x0 + w - 12, yB)];
  const region = [P(x0 + 12, 112), ...pat, P(x0 + w - 12, 112)];
  const pour = ramp(p, 0, 0.26);
  const strip = smooth(ramp(p, 0.38, 0.5)) * 46;
  const fire = ramp(p, 0.5, 0.66);
  const slurry = settle(region, polygonArea(region) * 0.96);
  const run = runSection(region, { x: 214, v: 520, T: 1.3 }, 0.96 * pour);
  const gel = ramp(p, 0.26, 0.38);
  const dy = (pts: Pt[]) => pts.map((q) => P(q.x, q.y - strip));
  const ax = 560;
  const ay = 170;
  const show = smooth(ramp(p, 0.66, 0.74));
  const fillU = ramp(p, 0.75, 0.88);
  const sol = ramp(p, 0.88, 0.99);
  const cold = ramp(p, 0.97, 1);
  const cav = [P(ax - 6, 78), P(ax - 6, 112), P(ax - 14, 118), P(ax - 14, 126), P(ax - 20, 130), P(ax - 20, ay), P(ax - 62, ay), P(ax - 62, ay + 34), P(ax + 62, ay + 34), P(ax + 62, ay), P(ax + 20, ay), P(ax + 20, 130), P(ax + 14, 126), P(ax + 14, 118), P(ax + 6, 112), P(ax + 6, 78)];
  const m = runSection(cav, { x: ax }, fillU);
  const c1 = casting('ceramic', () => ({ x0: ax - 96, y0: 78, w: 192, h: 160, metal: [cav], air: [rect(ax - 96, 78, 80, 14), rect(ax + 16, 78, 80, 14)], shrink: 0.02 }));
  return { x0, w, yB, pat, region, pour, strip, fire, slurry, run, gel, dy, ax, ay, show, fillU, sol, cold, cav, m, c1 };
}

export function plasterMoldFrame(p: number) {
  const x = 270;
  const bake = ramp(p, 0, 0.22);
  const u = ramp(p, 0.26, 0.62); // pouring, then the metal comes to rest
  const pour = u / plasterFlow.filled;
  const sol = ramp(p, 0.62, 0.96);
  const cold = ramp(p, 0.94, 1);
  const FULL = 82; // level of the metal in sprue and riser
  const cav = [P(176, 58), P(176, 224), P(214, 224), P(214, 214), P(226, 214), P(226, 130), P(242, 130), P(242, 196), P(346, 196), P(346, 130), P(362, 130), P(362, 214), P(374, 214), P(374, 224), P(392, 224), P(392, 76), P(404, 76), P(404, 236), P(164, 236), P(164, 58)];
  const part = [P(226, 130), P(242, 130), P(242, 196), P(346, 196), P(346, 130), P(362, 130), P(362, 214), P(226, 214)];
  const c = casting('plaster', () => ({ x0: 110, y0: 60, w: 350, h: 202, metal: [clipBelow(cav, FULL)], air: [rect(110, 60, 350, 16), rect(164, 60, 12, 22), rect(392, 60, 12, 22)], shrink: 0.03 }));
  const cooled = c.f.solid(sol, part);
  const mould = [rect(110, 76, 350, 186)];
  return { x, bake, u, pour, sol, cold, FULL, cav, part, c, cooled, mould };
}

export function lostFoamFrame(p: number) {
  const x0 = 150;
  const x1 = 610;
  const yB = 286;
  const lower = (1 - smooth(ramp(p, 0, 0.12))) * 70;
  const sandU = ramp(p, 0.12, 0.34);
  const fillU = ramp(p, 0.42, 0.82);
  const sol = ramp(p, 0.82, 0.98);
  const cold = ramp(p, 0.96, 1);
  const yTop = 92;
  // foam cluster: sprue, runner, two gates and a block with two bores
  const cl = [P(236, 64), P(236, 244), P(300, 244), P(300, 226), P(290, 226), P(290, 128), P(500, 128), P(500, 226), P(470, 226), P(470, 244), P(486, 244), P(486, 258), P(220, 258), P(220, 64)];
  const inGate = [P(330, 226), P(330, 244), P(440, 244), P(440, 226)];
  const bores = [rect(322, 128, 44, 74), rect(424, 128, 44, 74)];
  const c1 = casting('foam', () => ({ x0: 170, y0: 64, w: 380, h: 222, d: 3, metal: [cl], cores: [inGate, ...bores], air: [rect(170, 64, 380, 28)], shrink: 0.03 }));
  const mvy = (pts: Pt[]) => pts.map((q) => P(q.x, q.y - lower));
  // fill: sprue first (down), then runner, then the block from the bottom upwards
  const sprueU = clamp(fillU / 0.16, 0, 1);
  const runU = clamp((fillU - 0.16) / 0.12, 0, 1);
  const blockU = clamp((fillU - 0.28) / 0.72, 0, 1);
  const level = lerp(258, 128, blockU);
  const runX = lerp(236, 486, runU);
  const down = lerp(64, 258, sprueU);
  const block = [P(290, 226), P(290, 128), P(500, 128), P(500, 226)];
  const gates = [rect(300, 225, 30, 20), rect(440, 225, 30, 20)];
  const bulge = 34 * Math.sqrt(Math.max(0, Math.sin(Math.PI * Math.min(1, blockU * 1.02))));
  const front = (off: number): Pt[] => {
    const at = (i: number) => {
    const x = 290 + 5 * i;
    const dome = Math.max(...[315, 455].map((g) => Math.exp(-(((x - g) / 42) ** 2))));
    return P(x, clamp(level - bulge * (dome - 0.55) + 1.5 * Math.sin(x * 0.31 + blockU * 40) * Math.min(1, bulge / 8) - off, 128, 226));
    };
    return Array.from({ length: 43 }, (_, i) => at(i));
  };
  const gap = blockU > 0 && blockU < 1 ? 7 : 0;
  const foamBlock = blockU < 1 && level > 130 ? [P(500, 128), P(290, 128), ...(blockU > 0 ? front(gap) : [P(290, 226), P(500, 226)])] : [];
  const sandTop = lerp(yB - 8, yTop, sandU);
  return { x0, x1, yB, lower, sandU, fillU, sol, cold, yTop, cl, inGate, bores, c1, mvy, sprueU, runU, blockU, level, runX, down, block, gates, bulge, front, gap, foamBlock, sandTop };
}

export function verticalFlasklessFrame(p: number) {
  const cyc = 3;
  const q = Math.min(cyc - 1e-6, p * cyc);
  const k = Math.floor(q);
  const u = q - k;
  const T = 74; // cake thickness after the squeeze
  const open = 102;
  const xS = 330; // closed position of the swing plate
  const top = 96;
  const bot = 232;
  const shot = ramp(u, 0.02, 0.24);
  const squeeze = smooth(ramp(u, 0.26, 0.42));
  const swing = smooth(ramp(u, 0.46, 0.56)) * (1 - smooth(ramp(u, 0.9, 1)));
  const push = smooth(ramp(u, 0.56, 0.76));
  const back = smooth(ramp(u, 0.78, 0.92));
  const xLine = 488; // face of the mould string: the plate swings up in front of it
  const travel = xLine - xS;
  const xRam = xS - open + squeeze * (open - T) + push * (travel + 0) - back * (open - T + travel);
  const strip = push * T;
  const face = (x: number, s: number): Pt[] => [P(x, top), P(x, 132), P(x + s * 13, 138), P(x + s * 13, 176), P(x + s * 5, 180), P(x + s * 5, 196), P(x, 200), P(x, bot)];
  const half = [P(5.5, 80), P(5.5, top), P(4, 132), P(13, 138), P(13, 176), P(5, 180), P(5, 196), P(0, 200)];
  const hole = clipBelow([...half, ...half.slice(0, -1).reverse().map((v) => P(-v.x, v.y))], top);
  const poured = clipBelow(hole, 108);
  const c = casting('flaskless', () => ({ x0: -37, y0: top, w: 74, h: bot - top, d: 2, metal: [poured], air: [rect(-6, top, 12, 12)], shrink: 0.04 }));
  const a = -90 * swing * DEG;
  const up = 22 * smooth(Math.min(1, swing * 2)); // the plate is lifted clear of the string while it swings
  const piv = P(xS + 16, top - 4 - up);
  const plate = [...face(xS, -1), P(xS + 12, bot), P(xS + 12, top)].map((v) => P(v.x, v.y - up));
  const pour = ramp(u, 0.04, 0.44) / flasklessFlow.filled;
  return { cyc, q, k, u, T, open, xS, top, bot, shot, squeeze, swing, push, back, xLine, travel, xRam, strip, face, half, hole, poured, c, a, up, piv, plate, pour };
}

export function lowPressureFrame(p: number) {
  const cx = 330;
  const rise = ramp(p, 0.04, 0.14); // metal climbs the stalk
  const run = ramp(p, 0.14, 0.46); // and runs into the mould
  const pres = 0.55 * rise + 0.45 * run;
  const release = ramp(p, 0.82, 0.93);
  const sol = ramp(p, 0.46, 0.82);
  const cold = ramp(p, 0.84, 0.94);
  const open = smooth(ramp(p, 0.93, 1)) * 30;
  const yP = 196; // pot cover
  const tube = 12;
  // wheel cavity (hub, web, rim), gated at the hub
  const half = [P(0, 86), P(26, 86), P(26, 100), P(86, 108), P(86, 78), P(116, 78), P(116, 148), P(100, 148), P(94, 124), P(26, 120), P(20, 140), P(tube, 140), P(tube, 150)];
  const at = (s: 1 | -1) => (q: Pt) => P(cx + s * q.x, q.y);
  const cav = [...half.map(at(1)), ...half.map(at(-1)).reverse()];
  const feed = [...half, P(tube, 166), P(0, 166)];
  const stalk = rect(cx - tube, 150, 2 * tube, 112);
  const potIn = [P(cx - 130, yP + 14), P(cx - 118, 292), P(cx + 118, 292), P(cx + 130, yP + 14)];
  const tubeOut = [P(cx - tube - 7, 150), P(cx - tube - 7, 262), P(cx + tube + 7, 262), P(cx + tube + 7, 150)];
  const lvl0 = 222;
  const front = run > 0 ? (topOf(liquidAt(wheelFlow, run)) ?? 166) : lerp(lvl0, 166, rise);
  const used = polygonArea(cav) * run + 2 * tube * Math.max(0, lvl0 - Math.max(150, lerp(lvl0, 150, rise)));
  const lvlPot = lvl0 + ((used - release * 2 * tube * (lvl0 - 150)) / polygonArea(cav)) * 22;
  const stalkTop = release > 0 ? lerp(150, lvlPot, release) : run > 0 ? 150 : front;
  // the mould cools the rim, the metal in the stalk stays hot: the wheel freezes towards the gate
  const wheel = [...cav.slice(0, half.length), P(cx + tube, 190), P(cx - tube, 190), ...cav.slice(half.length)];
  const c = casting('wheel', () => ({
    x0: cx - 150, y0: 44, w: 300, h: 146, metal: [wheel],
    chills: [rect(cx - 150, 44, 84, 146), rect(cx + 66, 44, 84, 146)],
    start: (x, y) => (y > 150 ? 1.5 : 1.12 - 0.12 * Math.min(1, Math.abs(x - cx) / 80)),
  }));
  const frozen = c.f.solid(sol, cav);
  const pNow = (release > 0 ? 1 - release : pres) * 0.1;
  return { cx, rise, run, pres, release, sol, cold, open, yP, tube, half, at, cav, feed, stalk, potIn, tubeOut, lvl0, front, used, lvlPot, stalkTop, wheel, c, frozen, pNow };
}

export function semicentrifugalFrame(p: number) {
  const cx = 300;
  const turns = p * 7;
  const fill = ramp(p, 0.08, 0.6);
  const pour = fill / rotorFlow.filled;
  const sol = ramp(p, 0.6, 0.97);
  const cold = ramp(p, 0.95, 1);
  // right half cavity (r, z): hub, spoke/web, rim
  const half = [P(16, 96), P(52, 96), P(52, 148), P(150, 148), P(150, 112), P(186, 112), P(186, 212), P(150, 212), P(150, 176), P(52, 176), P(52, 226), P(16, 226)];
  const R = (pts: Pt[]) => pts.map((q) => P(cx + q.x, q.y));
  const L = (pts: Pt[]) => pts.map((q) => P(cx - q.x, q.y));
  const at = (s: 1 | -1) => (q: Pt) => P(cx + s * q.x, q.y);
  const bore = [P(0, 66), P(16, 66), ...half.slice(0, 11), P(0, 226)];
  // surface of the metal in the hub at the end of the pour: a paraboloid
  const top = [P(0, 117.8), P(9, 117), P(17, 116.2), P(26, 112.6), P(31, 109), P(33.6, 103), P(36.4, 96)];
  const metal = [...top, ...half.slice(1, 11), P(0, 226)];
  const c = casting('rotor', () => ({ x0: cx - 214, y0: 66, w: 428, h: 184, d: 3, metal: [[...R(metal), ...L(metal).reverse()]], chills: [rect(cx - 214, 66, 162, 184), rect(cx + 52, 66, 162, 184)], air: [[P(cx - 16, 66), P(cx + 16, 66), P(cx + 16, 96), ...R(top).reverse(), ...L(top), P(cx - 16, 96)]] }));
  const frozen = c.f.solid(sol);
  const floor = Math.max(73, ...liquidAt(rotorFlow, fill).flatMap((l) => l.filter((q) => q.x < 5).map((q) => q.y))); // foot of the stream
  return { cx, turns, fill, pour, sol, cold, half, R, L, at, bore, top, metal, c, frozen, floor };
}

export function centrifugingFrame(p: number) {
  const c = P(250, 160);
  const ang = -(p * p * 900 + p * 500);
  const fill = ramp(p, 0.1, 0.66);
  const sol = ramp(p, 0.66, 0.97);
  const cold = ramp(p, 0.95, 1);
  // bracket-shaped cavity with its runner in local radial coordinates (u outward, v tangential)
  const cav = [P(14, -4), P(84, -4), P(84, -8), P(92, -8), P(92, -26), P(126, -26), P(126, -12), P(112, -12), P(112, 10), P(126, 10), P(126, 26), P(92, 26), P(92, 8), P(84, 8), P(84, 4), P(14, 4)];
  const frozen = casting('spun', () => ({ x0: 8, y0: -36, w: 126, h: 72, d: 1.8, metal: [cav], chills: [rect(70, -36, 64, 72)] }));
  const loc = (pts: Pt[], a: number) => pts.map((q) => P(c.x + q.x * Math.cos(a) - q.y * Math.sin(a), c.y + q.x * Math.sin(a) + q.y * Math.cos(a)));
  const n = 5;
  const reach = clamp(fill / 0.2, 0, 1);
  return { c, ang, fill, sol, cold, cav, frozen, loc, n, reach };
}

export function stripCastingFrame(p: number) {
  const x0 = 220;
  const x1 = 470;
  const t = 18;
  const R = 34;
  const tilt = 5;
  const c0 = P(x0, 150);
  const travel = p * 620;
  const L = x1 - x0;
  const sump = 0.72 * L; // where the two shells meet
  const shell = (x: number) => (t / 2) * Math.min(1, Math.sqrt(Math.max(0, x - x0) / sump));
  const xs = Array.from({ length: 25 }, (_, i) => lerp(x0, x1, i / 24));
  const yc = 150;
  const liquid = [...xs.map((x) => P(x, yc - t / 2 + shell(x))), ...xs.map((x) => P(x, yc + t / 2 - shell(x))).reverse()];
  return { x0, x1, t, R, tilt, c0, travel, L, sump, shell, xs, yc, liquid };
}

export function singleCrystalFrame(p: number) {
  const cx = 270;
  const yF = 168; // solidification front stays at the baffle
  const H = 142;
  const s = p * (H - 4); // withdrawal
  const yb = yF + s; // top of the chill plate (mould bottom)
  const z = (h: number) => yb - h; // height h above the chill
  // mould interior: starter block, helical selector, blade root, airfoil
  const wid: [number, number, number][] = [
    [0, -26, 26],
    [26, -26, 26],
    [32, -5, 5],
    [38, 5, 13],
    [44, -13, -5],
    [50, 5, 13],
    [56, -5, 5],
    [64, -24, 24],
    [78, -24, 24],
    [82, -14, 13],
    [110, -12, 14],
    [H - 10, -9, 16],
    [H, -9, 16],
  ];
  const outline = (h0: number, h1: number): Pt[] => {
    const L: Pt[] = [];
    const R: Pt[] = [];
    const at = (h: number): [number, number] => {
      for (let i = 1; i < wid.length; i++)
        if (h <= wid[i][0]) {
          const u = (h - wid[i - 1][0]) / (wid[i][0] - wid[i - 1][0]);
          return [lerp(wid[i - 1][1], wid[i][1], u), lerp(wid[i - 1][2], wid[i][2], u)];
        }
      return [wid[wid.length - 1][1], wid[wid.length - 1][2]];
    };
    for (let h = h0; h < h1; h += 2) {
      const [a, b] = at(h);
      L.push(P(cx + a, z(h)));
      R.push(P(cx + b, z(h)));
    }
    const [a, b] = at(h1);
    L.push(P(cx + a, z(h1)));
    R.push(P(cx + b, z(h1)));
    return [...L, ...R.reverse()];
  };
  const solidH = Math.min(H, s);
  const full = outline(0, H);
  const shellOut = [P(cx - 36, z(0)), P(cx - 36, z(28)), P(cx - 22, z(34)), P(cx - 22, z(58)), P(cx - 33, z(62)), P(cx - 33, z(80)), P(cx - 24, z(86)), P(cx - 20, z(H + 6)), P(cx + 27, z(H + 6)), P(cx + 24, z(86)), P(cx + 33, z(80)), P(cx + 33, z(62)), P(cx + 22, z(58)), P(cx + 22, z(34)), P(cx + 36, z(28)), P(cx + 36, z(0))];
  return { cx, yF, H, s, yb, z, wid, outline, solidH, full, shellOut };
}

export function czochralskiFrame(p: number) {
  const cx = 290;
  const Rc = 108;
  const yb = 290;
  const y0 = 176; // initial melt level
  const Lmax = 190;
  const L = smooth(ramp(p, 0.08, 1)) * 0.25 * Lmax + ramp(p, 0.08, 1) * 0.75 * Lmax;
  // boule radius as a function of the distance from the seed
  const rB = 50;
  const rOf = (l: number) => (l < 22 ? lerp(6, 2.6, l / 22) : l < 52 ? 2.6 + (rB - 2.6) * Math.sin((clamp((l - 22) / 30, 0, 1) * Math.PI) / 2) ** 1.4 : rB);
  const vol = Array.from({ length: 80 }, (_, i) => rOf(((i + 0.5) * L) / 80) ** 2 * (L / 80)).reduce((a, b) => a + b, 0);
  const lvl = y0 + (vol / (Rc - 8) ** 2) * (2.33 / 2.57); // solid Si is lighter than the melt
  const ls = Array.from({ length: 60 }, (_, i) => (i * L) / 59);
  // l = 0 at the seed (top), l = L at the interface
  const yOf = (l: number) => lvl - (L - l);
  const body = [...ls.map((l) => P(cx - rOf(l), yOf(l))), ...ls.map((l) => P(cx + rOf(l), yOf(l))).reverse()];
  const rN = rOf(L);
  const ySeed = lvl - L;
  const rot = p * 10;
  const inn = [P(cx - Rc + 8, 120), P(cx - Rc + 8, yb - 30), P(cx - Rc + 34, yb - 8), P(cx + Rc - 34, yb - 8), P(cx + Rc - 8, yb - 30), P(cx + Rc - 8, 120)];
  const mel = clipBelow(inn, lvl);
  return { cx, Rc, yb, y0, Lmax, L, rB, rOf, vol, lvl, ls, yOf, body, rN, ySeed, rot, inn, mel };
}

export function meltSpinningFrame(p: number) {
  const c = P(300, 210);
  const R = 104;
  const turns = p * 9;
  const aJ = -100 * DEG; // jet hits just before the top
  const hit = P(c.x + R * Math.cos(aJ), c.y + R * Math.sin(aJ));
  const aOff = aJ + 36 * DEG; // ribbon leaves the wheel tangentially
  const lvl = lerp(26, 62, p);
  const cru = [P(hit.x - 19, 14), P(hit.x - 19, 72), P(hit.x - 4, 84), P(hit.x - 4, 90), P(hit.x + 4, 90), P(hit.x + 4, 84), P(hit.x + 19, 72), P(hit.x + 19, 14)];
  const inner = [P(hit.x - 14, 14), P(hit.x - 14, 70), P(hit.x - 1.6, 81), P(hit.x - 1.6, 90), P(hit.x + 1.6, 90), P(hit.x + 1.6, 81), P(hit.x + 14, 70), P(hit.x + 14, 14)];
  const off = P(c.x + R * Math.cos(aOff), c.y + R * Math.sin(aOff));
  const tan = P(-Math.sin(aOff), Math.cos(aOff));
  const free = Array.from({ length: 26 }, (_, i) => {
    const s = i * 15;
    return P(off.x + tan.x * s, off.y + tan.y * s + 0.00016 * s * s * s * 0.25 - Math.sin(s * 0.05 - p * 60) * Math.min(5, s * 0.03));
  });
  const onWheel = arcPts(c.x, c.y, R + 1, aJ, aOff, 14);
  const dx = 640;
  const dy = 204;
  const rr = 74;
  const surf = dy + 26;
  const shellAt = (x: number) => 13 * Math.sqrt(clamp((x - (dx - 34)) / 72, 0, 1));
  const xs = Array.from({ length: 20 }, (_, i) => dx - 34 + (i * (rr + 34)) / 19);
  return { c, R, turns, aJ, hit, aOff, lvl, cru, inner, off, tan, free, onWheel, dx, dy, rr, surf, shellAt, xs };
}

export function fluiditySpiralFrame(p: number) {
  const c = P(230, 162);
  const turnsN = 2.6;
  const pts = Array.from({ length: 150 }, (_, i) => {
    const a = (i / 149) * turnsN * TAU;
    const r = 20 + (a / TAU) * 40;
    return P(c.x + r * Math.cos(a), c.y + r * Math.sin(a));
  });
  const L = pathLen(pts);
  const Lf = 0.74 * L; // fluidity index of this alloy and superheat
  const tFill = ramp(p, 0.1, 0.62);
  const s = Lf * (1 - (1 - tFill) ** 1.6);
  const freeze = ramp(p, 0.3, 0.85);
  const run = partial(pts, Math.max(0.1, s));
  const wet = ramp(p, 0.06, 0.1);
  const set = smooth(ramp(p, 0.72, 0.98)); // basin and sprue freeze last
  const mmPx = 900 / L; // the standard spiral is drawn at about 900 mm
  const tipA = along(pts, s);
  const liquidS = Math.max(0, s * (1 - freeze) - 2);
  const sx = 600;
  const lvl = 112;
  const cup = [P(sx - 36, 100), P(sx - 10, 150), P(sx - 10, 214), P(sx + 10, 214), P(sx + 10, 150), P(sx + 36, 100)];
  return { c, turnsN, pts, L, Lf, tFill, s, freeze, run, wet, set, mmPx, tipA, liquidS, sx, lvl, cup };
}
