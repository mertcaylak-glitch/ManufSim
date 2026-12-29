/**
 * State of every drawing of the sheet-forming gallery at a moment: tool positions, material and constants on top of frames.ts.
 * Read by the 2D drawings (scene.ts) and by the 3D views, so both always show the same moment. Lengths are px of the drawing.
 */
import { arcPts, polylineLength, type Pt } from '../../core/geometry2d';
import { EASE } from '../../core/kinematics';
import { DEG, clamp, lerp } from '../../core/numeric';
import { rotate } from '../../core/shapes';
import { P, TAU, mod } from '../../core/tech';
import * as F from './frames';

export const ramp = (p: number, a: number, b: number) => clamp((p - a) / (b - a), 0, 1);
export const smooth = (u: number) => u * u * (3 - 2 * u);
const { cx } = F;
export const VW = 760;
export const VH = 320;

export function progressivePose(p: number) {
  const { pitch, x1, strokes, wS } = F.PROG;
  const f = F.progressiveFrame(p);
  const yT = 186; // plan view of the strip
  const yMid = yT + wS / 2;
  const st = [0, 1, 2, 3].map((s) => x1 + s * pitch);
  let lastParted = -1;
  for (let j = 0; j < strokes; j++) if (f.done(j, 3)) lastParted = j;
  const front = lastParted >= 0 ? f.partX(lastParted) - pitch / 2 : x1 + pitch / 2 + f.advance;
  const down = f.down;
  const yS = 118; // strip in the elevation
  const yP = yS - 24 + 26 * down; // punch faces
  return { pitch, x1, strokes, wS, f, yT, yMid, st, lastParted, front, down, yS, yP };
}

export function compoundPose(p: number) {
  const x0 = 290;
  const yS = 168;
  const t = 12;
  const Ro = 92;
  const Ri = 26;
  const c = 1.6;
  const down = smooth(ramp(p, 0.04, 0.4));
  const up = smooth(ramp(p, 0.52, 0.8));
  const eject = smooth(ramp(p, 0.78, 0.88));
  const yU = yS - 34 + 34 * down + 22 * down - 70 * up; // face of the upper die and the piercing punch
  const strain = clamp((yU - yS) / (0.45 * t), 0, 1);
  const done = yU - yS >= 0.45 * t || p > 0.4;
  // the die pushes the strip down, the piercing punch pushes the slug down; the washer stays on the blanking punch
  const sY = Math.max(yS, yU);
  const deep = 22;
  const slugY = yS + (up > 0 ? deep : Math.max(0, yU - yS)) + 150 * ramp(p, 0.36, 0.62) ** 2;
  const blow = 330 * ramp(p, 0.88, 1) ** 1.5; // an air jet takes the finished washer away
  const washerY = up > 0 ? yU - deep + (deep + 5) * eject : yS;
  const knock = up > 0 ? washerY : Math.min(yU, yS);
  return { x0, yS, t, Ro, Ri, c, down, up, eject, yU, strain, done, sY, deep, slugY, blow, washerY, knock };
}

/** Sheared edge zones drawn on a vertical edge at x: rollover, burnish, fracture, burr. */
export function edgeProfile(x: number, y: number, t: number, s: 1 | -1, fine: boolean): Pt[] {
  return fine
    ? [P(x - s * 1.6, y), P(x, y + 2), P(x, y + t)]
    : [P(x - s * 7, y), P(x - s * 2, y + t * 0.05), P(x, y + t * 0.12), P(x, y + t * 0.42), P(x - s * 2.6, y + t * 0.6), P(x - s * 4.2, y + t * 0.8), P(x - s * 5, y + t), P(x - s * 5.6, y + t + 4), P(x - s * 7, y + t)];
}

export function fineBlankPose(p: number) {
  const { fineTl } = F;
  const at = fineTl.at(p);
  const t = 18;
  const yS = 130;
  const half = 84;
  const c = 0.9;
  const x0 = 270;
  const eC = fineTl.e(p, 'clamp');
  const hb = yS - 22 * (1 - eC);
  const vr = 7 * eC;
  const dyCut = (t + 5) * fineTl.u(p, 'blank');
  const eject = fineTl.e(p, 'eject');
  const dy = dyCut * (1 - eject) - 4 * eject;
  const yPunch = at.name === 'eject' ? yS + dy - 40 * eject : at.name === 'clamp' || at.name === 'support' ? yS - 26 * (1 - eC) : yS + dy;
  const cpTop = yS + t + dy + 22 * (1 - fineTl.e(p, 'support'));
  return { fineTl, at, t, yS, half, c, x0, eC, hb, vr, dyCut, eject, dy, yPunch, cpTop };
}

export function shavingPose(p: number) {
  const t = 64;
  const yD = 168; // die top
  const xd = 330; // die opening edge (right side of the part)
  const allow = 13;
  const z = smooth(ramp(p, 0.12, 0.8)) * (t + 16);
  const app = 1 - smooth(ramp(p, 0, 0.12)) + 1.6 * smooth(ramp(p, 0.84, 1)); // punch comes down, and goes up again
  const yT = yD - t - 2 + z; // part top
  const prof = edgeProfile(xd + allow, yT, t, 1, false);
  const cutY = clamp(yD, yT, yT + t);
  // part outline: rough edge above the die edge, shaved edge below it
  const roughUp = prof.filter((q) => q.y < cutY);
  const part = [P(60, yT), ...(z > 2 ? [...roughUp, P(xd + allow - 3, cutY), P(xd, cutY), P(xd, yT + t)] : prof), P(60, yT + t)];
  const L = Math.max(0, yT + t - yD);
  const chip: Pt[] = [];
  const turns = L / 78;
  for (let i = 0; i <= 60; i++) {
    const a = (i / 60) * Math.max(0.02, turns) * TAU;
    const r = 15 - 5 * (i / 60) * Math.min(1.4, turns);
    chip.push(P(xd + 22 + 1 * a - r * Math.cos(a) + 0, yD - 7 - r * Math.sin(a) - 0));
  }
  return { t, yD, xd, allow, z, app, yT, prof, cutY, roughUp, part, L, chip, turns };
}

export function slittingPose(p: number) {
  const { w, xK, travelMax } = F.SLIT;
  const yT = 34;
  const travel = clamp(p, 0, 1) * travelMax;
  const head = 250 + travel;
  const r = 35;
  const knives = [1, 2, 3].map((k) => yT + (k * w) / 4);
  const xe = 620;
  const yc = 238;
  const t = 8;
  const a = travel / r;
  const ov = 4;
  return { w, xK, travelMax, yT, travel, head, r, knives, xe, yc, t, a, ov };
}

export function flangingPose(p: number) {
  const { R1, R2, h } = F.FLANGE;
  const phi = (Math.PI / 2) * EASE.inOut(clamp((p - 0.08) / 0.84, 0, 1));
  const C1 = P(190, 258);
  const a0 = -150 * DEG;
  const a1 = -30 * DEG;
  const eS = F.flangeEdgeStrain(R1, h, phi, true);
  const eT = F.flangeEdgeStrain(R2, h, phi, false);
  const amp = 24 * Math.sqrt(Math.max(0, -eS));
  const C2 = P(560, -24);
  const b0 = 38 * DEG;
  const b1 = 142 * DEG;
  const ri = R2 - h * Math.cos(phi);
  return { R1, R2, h, phi, C1, a0, a1, eS, eT, amp, C2, b0, b1, ri };
}

export function rollFormPose(p: number) {
  const { stands, tp } = F.ROLLF;
  const X = stands.map((x) => x * 1.08 - 6);
  const r = 34;
  const yW = 104;
  const hF = 34;
  const travel = clamp(p, 0, 1) * 720;
  const head = 60 + travel;
  const ang = (k: number) => (90 * (k + 1)) / X.length;
  const flangeAt = (x: number) => {
    for (let k = 0; k < X.length; k++) {
      const xa = k === 0 ? X[0] - 60 : X[k - 1];
      if (x <= X[k]) return hF * Math.sin(lerp(k === 0 ? 0 : ang(k - 1), ang(k), smooth(clamp((x - xa) / (X[k] - xa), 0, 1))) * DEG);
    }
    return hF;
  };
  const xe = Math.min(head, VW);
  const xs = Array.from({ length: 121 }, (_, i) => lerp(0, xe, i / 120));
  const web = 22;
  const fl = 26;
  return { stands, tp, X, r, yW, hF, travel, head, ang, flangeAt, xe, xs, web, fl };
}

export function incrementalPose(p: number) {
  const { y0, R0, Z, psi, turns, t0 } = F.INC;
  const pp = clamp(p, 0, 1);
  const z = Z * pp;
  const rC = R0 - z / Math.tan(psi);
  const phi = TAU * turns * pp;
  const x0 = 270;
  const tw = t0 * Math.cos(psi);
  const xt = x0 + rC * Math.cos(phi);
  const op = 0.3 + 0.7 * Math.abs(Math.cos(phi)) ** 4;
  const tipY = y0 + z - t0 / 2 - 9;
  return { y0, R0, Z, psi, turns, t0, pp, z, rC, phi, x0, tw, xt, op, tipY };
}

export function tubeHydroPose(p: number) {
  const { cy, R0, t, Rc, xa, xb, feed, x0, x1 } = F.THYD;
  const e = EASE.inOut(clamp((p - 0.12) / 0.8, 0, 1));
  const fd = feed * e;
  const xl = x0 + fd;
  const xr = x1 - fd;
  const rDie = (x: number) => R0 + t / 2 + (Rc - R0) * F.bumpG(x, xa, xb);
  const rTube = (x: number) => R0 + e * (Rc - R0) * F.bumpG(x, xa, xb);
  const xs = Array.from({ length: 121 }, (_, i) => lerp(xl, xr, i / 120));
  // wall from volume constancy of the tube (feed shortens it, the bulge stretches it)
  const V0 = (x1 - x0) * R0 * t;
  const area = xs.slice(1).reduce((s, x, i) => s + ((rTube(x) + rTube(xs[i])) / 2) * Math.hypot(x - xs[i], rTube(x) - rTube(xs[i])), 0);
  const tn = V0 / area;
  const wall = [...xs.map((x) => P(x, cy - rDie(x) * 0 - (rTube(x) + t / 2))), ...[...xs].reverse().map((x) => P(x, cy - (rTube(x) + t / 2 - tn)))];
  const dieXs = Array.from({ length: 121 }, (_, i) => lerp(40, 680, i / 120));
  const dieUp = [P(40, 2), P(680, 2), ...[...dieXs].reverse().map((x) => P(x, cy - rDie(x)))];
  const fluid = [...xs.map((x) => P(x, cy - rTube(x) + t / 2)), ...[...xs].reverse().map((x) => P(x, cy + rTube(x) - t / 2))];
  return { cy, R0, t, Rc, xa, xb, feed, x0, x1, e, fd, xl, xr, rDie, rTube, xs, V0, area, tn, wall, dieXs, dieUp, fluid };
}

export function superplasticPose(p: number) {
  const { y0, xa, xb, D, t0 } = F.SPF;
  const prof = F.spfProfile(p);
  const L = polylineLength(prof);
  const tNow = (t0 * (xb - xa)) / L;
  const eps = Math.log(L / (xb - xa));
  return { y0, xa, xb, D, t0, prof, L, tNow, eps };
}

export function spfDbPose(p: number) {
  const heat = smooth(ramp(p, 0.02, 0.2));
  const bond = ramp(p, 0.1, 0.32);
  const e = smooth(ramp(p, 0.34, 0.96));
  const x0 = 90;
  const L = 540;
  const n = 6; // bonds along the panel
  const t = 8;
  const H = 96 * e; // extra height
  const yB = 226;
  const pitch = L / n;
  const yBot = yB - t / 2;
  const yTop = yB - 2.5 * t - H;
  const bw = 20; // bonded land
  // core bonded alternately to the bottom and the top face sheet
  const core: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const x = x0 + i * pitch;
    const y = i % 2 === 0 ? yB - 1.5 * t : yTop + t;
    core.push(P(x - bw / 2, y), P(x + bw / 2, y));
  }
  const L0 = L + bw;
  const Lc = polylineLength(core);
  const tc = (t * L0) / Lc;
  const hot = 0.2 + 0.8 * heat;
  return { heat, bond, e, x0, L, n, t, H, yB, pitch, yBot, yTop, bw, core, L0, Lc, tc, hot };
}

export function empPose(p: number) {
  const { cy, Rf, t, xa, xb, grooves } = F.EMP;
  const at = F.empTl.at(p);
  const e = F.empTl.e(p, 'form');
  const rT = F.empTube(e);
  const xs = Array.from({ length: 121 }, (_, i) => lerp(220, 640, i / 120));
  const tube = [...xs.map((x) => P(x, cy - rT(x) - t / 2)), ...[...xs].reverse().map((x) => P(x, cy - rT(x) + t / 2))];
  const fitR = (x: number) => Rf - grooves.reduce((s, g) => s + 7 * F.bumpG(x, g - 6, g + 6, 6), 0);
  const fx = Array.from({ length: 121 }, (_, i) => lerp(120, 640, i / 120));
  const fitting = [...fx.map((x) => P(x, cy - fitR(x))), ...[...fx].reverse().map((x) => P(x, cy + fitR(x)))];
  const on = at.name === 'discharge' || at.name === 'form';
  const I = at.name === 'discharge' ? F.empTl.u(p, 'discharge') : at.name === 'form' ? 1 - 0.7 * F.empTl.u(p, 'form') : 0;
  const V = at.name === 'charge' ? F.empTl.u(p, 'charge') : at.name === 'hold' ? 0 : Math.max(0, 1 - F.empTl.u(p, 'discharge'));
  return { cy, Rf, t, xa, xb, grooves, at, e, rT, xs, tube, fitR, fx, fitting, on, I, V };
}

export function peenPose(p: number) {
  const { x0, y0, t } = F.PEEN;
  const f = F.peenSheet(p);
  const yAt = (x: number) => f.pts.reduce((b, q) => (Math.abs(q.x - x) < Math.abs(b.x - x) ? q : b), f.pts[0]).y;
  const nz = P(f.xn, 22);
  return { x0, y0, t, f, yAt, nz };
}

export function laserPose(p: number) {
  const { x0, xb, x1, y0, t, scans } = F.LASER;
  const f = F.laserAngle(p);
  const free = rotate([P(xb, y0), P(x1, y0)], P(xb, y0), -f.angle);
  const glow = f.heat ? Math.sin((Math.PI * f.u) / 0.4) : Math.max(0, 1 - (f.u - 0.4) / 0.3);
  return { x0, xb, x1, y0, t, scans, f, free, glow };
}

export function embossPose(p: number) {
  const f = F.embossFrame(p);
  const xs = Array.from({ length: 141 }, (_, i) => lerp(100, 620, i / 140));
  const mid = xs.map((x) => P(x, f.S(x)));
  const st = polylineLength(mid) / 520 - 1;
  return { f, xs, mid, st };
}

export function redrawPose(p: number) {
  const { yd, D1, D2, t, H1 } = F.REDRAW;
  const f = F.redrawFrame(p);
  const r2 = D2 / 2 + t / 2;
  const yb = yd + f.h - (t / 2) * (1 - clamp(f.h / 8, 0, 1)); // mid-plane of the cup bottom: flat on the die at first
  const half = (s: number): Pt[] => {
    const pts: Pt[] = [P(cx + s * (r2 - 6), yb), P(cx + s * r2, yb - Math.min(6, f.h * 0.5))];
    if (f.Hold <= 0 && f.Ro < r2 + 6) return [...pts, P(cx + s * r2, yd - t / 2)]; // no flange left: straight wall
    pts.push(P(cx + s * r2, yd - t / 2 + Math.min(5, f.h * 0.4)), P(cx + s * (r2 + 5), yd - t / 2), P(cx + s * Math.max(r2 + 6, f.Ro - (f.Hold > 0 ? 8 : 0)), yd - t / 2));
    if (f.Hold > 2) pts.push(P(cx + s * (D1 / 2 - t / 2), yd - t / 2 - 5), P(cx + s * (D1 / 2 - t / 2), yd - t / 2 - f.Hold));
    return pts;
  };
  const sIn = D2 / 2 + t + 1;
  const sOut = D1 / 2 - t - 1;
  return { yd, D1, D2, t, H1, f, r2, yb, half, sIn, sOut };
}

export function honeycombPose(p: number) {
  const { a, foils, yBase } = F.HONEY;
  const th = lerp(2, 60, EASE.inOut(clamp((p - 0.12) / 0.8, 0, 1))) * DEG;
  return { a, foils, yBase, th };
}

export function corrugationPose(p: number) {
  // the rolls make the profile, the strip runs on over the table, is cut to length and laid on the stack
  const n = 8;
  const rp = 46;
  const pitch = (TAU * rp) / n;
  const A = pitch / 3; // cell wall
  const h = A * 0.866;
  const W = 7 * pitch; // length of one sheet
  const sheets = 6;
  const sx = 482;
  const first = sx + W - 176; // travel until the first sheet is complete
  const fall = 0.62 * W;
  const total = first + (sheets - 1) * W + fall + 0.3 * W;
  const travel = p * total;
  const cuts = Math.max(0, Math.floor((travel - first) / W) + 1);
  const y0 = 118;
  const c1 = P(176, y0 - rp);
  const c2 = P(176, y0 + rp);
  const a = travel / rp;
  /** Trapezoidal profile between two stations; `lead` is the position of a trough. */
  const profile = (xa: number, xb: number, lead: number, y: number, grow = false): Pt[] => {
    const at = (x: number) => {
      const u = mod((x - lead) / pitch, 1);
      return (h / 2) * clamp((Math.abs(u - 0.5) * 4 - 1) * 3, -1, 1);
    };
    const xs = [xa, xb];
    for (let k = Math.floor((xa - lead) / pitch) - 1; lead + k * pitch < xb; k++) for (const u of [1 / 6, 1 / 3, 2 / 3, 5 / 6]) { const x = lead + (k + u) * pitch; if (x > xa && x < xb) xs.push(x); }
    return xs.sort((q, r) => q - r).map((x) => P(x, y + at(x) * (grow ? clamp((x - 160) / 16, 0, 1) : 1)));
  };
  const xEnd = 176 + travel - cuts * W;
  const foil = [P(40, y0), P(161, y0), ...(xEnd > 162 ? profile(162, xEnd, 176 + travel, y0, true) : [])];
  const table = 292;
  const yOf = (i: number) => table - 2 - h / 2 - i * (h + 2.4);
  // every second sheet is laid half a pitch further, so that crest meets trough
  const laying = Array.from({ length: Math.min(cuts, sheets) }, (_, i) => {
    const u = clamp((travel - first - i * W) / fall, 0, 1);
    return { u, y: lerp(y0, yOf(i), smooth(u)), slip: (i % 2) * (pitch / 2) * smooth(clamp(u * 1.6, 0, 1)) };
  });
  const laid = laying.filter((q) => q.u >= 1).length;
  return { n, rp, pitch, A, h, W, sheets, sx, first, fall, total, travel, cuts, y0, c1, c2, a, profile, xEnd, foil, table, yOf, laying, laid };
}

export function tailorPose(p: number) {
  const weld = ramp(p, 0.04, 0.62);
  const form = smooth(ramp(p, 0.7, 0.98));
  const y0 = 34;
  const y1 = 240;
  const yL = lerp(y0, y1, weld);
  const xw = 170;
  const py = 232;
  const D = 46 * form;
  const bend = (x: number) => P(x, py + D * smooth(clamp((x - 350) / 40, 0, 1)) * (1 - smooth(clamp((x - 640) / 40, 0, 1))));
  const xsh = 500 - 14 * form;
  const xsA = Array.from({ length: 30 }, (_, i) => lerp(310, xsh, i / 29));
  const xsB = Array.from({ length: 30 }, (_, i) => lerp(xsh, 730, i / 29));
  return { weld, form, y0, y1, yL, xw, py, D, bend, xsh, xsA, xsB };
}

export function transferPose(p: number) {
  const n = 3;
  const { u } = F.cyc(p, n);
  // one stroke of the press, then the parts move on: knock-outs lift them, fingers grip, carry and let go, the parts sit down
  const press = Math.sin(Math.PI * clamp(u / 0.56, 0, 1));
  const up = smooth(ramp(u, 0.42, 0.58));
  const grip = ramp(u, 0.58, 0.64) * (1 - ramp(u, 0.9, 0.95));
  const move = smooth(ramp(u, 0.64, 0.9));
  const down = smooth(ramp(u, 0.92, 1));
  const X = [120, 290, 460, 630];
  const yD = 196; // mid-plane of a sheet lying on the dies
  const yB = 290; // base plate
  const t = 5;
  const PIN = 8; // the pierce pin reaches further than the punch around it
  const CLEAR = 6; // lifted parts clear the die face
  // volume/area constant: D0² = d1² + 4 d1 h1 = d2² + 4 d2 h2
  const D0 = 128;
  const d1 = 74;
  const h1 = (D0 * D0 - d1 * d1) / (4 * d1);
  const d2 = 54;
  const h2 = (D0 * D0 - d2 * d2) / (4 * d2);
  const Ds = [d1, d2, d2];
  const Hs = [h1, h2, h2];
  /** Mid-line of one side of a cup from the middle outwards; x from its axis. Rim at height y, a flange while it is being drawn. */
  const cupPath = (y: number, d: number, h: number, flange = 0, hole = 0): Pt[] => {
    const R = d / 2;
    const c = Math.min(5, 0.55 * h); // corners fit into a cup that is still shallow
    const wide = flange > R + 0.8 * c;
    return [P(hole, y + h), P(R - c, y + h), P(R, y + h - c), P(R, y + (wide ? 0.8 * c : 0)), ...(wide ? [P(R + 0.8 * c, y), P(flange, y)] : [])];
  };
  /** The first cup stands on the second die; its bottom is pushed in by b and the wall follows over the die radius. */
  const redrawnPath = (b: number): Pt[] => {
    if (b >= h2 - 1e-6) return cupPath(yD, d2, h2);
    const hold = Math.max(0, h1 - (d2 * b) / d1);
    const Ro = hold > 0 ? d1 / 2 : Math.sqrt(Math.max((d2 * d2) / 4, (d1 * d1) / 4 + d1 * h1 - d2 * b));
    const r = d2 / 2;
    const c = Math.min(5, 0.55 * b);
    const c2 = Math.min(5, hold);
    return [
      P(0, yD + b),
      ...(b > 0.3 ? [P(r - c, yD + b), P(r, yD + b - c), P(r, yD + 0.8 * c)] : []),
      ...(Ro > r + 0.8 * c + c2 ? [P(r + 0.8 * c, yD), P(Ro - c2, yD)] : []),
      ...(hold > 0.3 ? [P(Ro, yD - c2), P(Ro, yD - hold)] : []),
    ];
  };
  // depth of the punch faces below the sheet on the die: the metal follows the punch and stays when it goes back
  const travel = (k: number) => (u < 0.28 ? press : 1) * (92 + Hs[k] - t / 2) - 92 + t / 2;
  // slug of the pierced hole: goes down with the pin, then falls through the base
  const slug = yD - t / 2 + h2 + PIN + (u < 0.28 ? travel(2) - h2 : 900 * (u - 0.28) ** 2);
  const pierced = travel(2) + PIN > h2;
  const carry = 170 * move;
  const lifted = (k: number) => yD - (Hs[k] + CLEAR) * up;
  const h = clamp(travel(0), 0, h1);
  const flange = Math.sqrt(Math.max((d1 / 2) ** 2, (D0 * D0) / 4 - d1 * h));
  /** Die k: outer radius of its cavity, knock-out pad now (y) and at rest. */
  const dies = [0, 1, 2].map((k) => {
    const raised = up * (1 - (k === 2 ? down : smooth(ramp(u, 0.66, 0.78)))); // the third pad waits for the next cup and sinks with it
    const rest = yD + Hs[k] + t / 2;
    return { R: Ds[k] / 2 + t / 2 + 1, rest, y: rest - (Hs[k] + CLEAR) * raised, inner: k === 2 ? 13 : 0 };
  });
  /** Punch k: radius and height of its face. */
  const punches = [0, 1, 2].map((k) => ({ R: Ds[k] / 2 - t / 2 - 1, y: yD - 92 + press * (92 + Hs[k] - t / 2) }));
  const seen = ramp(u, 0.52, 0.58) * (1 - ramp(u, 0.95, 1)); // transfer fingers
  const leave = 180 * smooth(ramp(u, 0.3, 0.62));
  const enter = 190 * (1 - smooth(ramp(u, 0.74, 0.98)));
  return { n, u, press, up, grip, move, down, X, yD, yB, t, PIN, CLEAR, D0, d1, h1, d2, h2, Ds, Hs, cupPath, redrawnPath, travel, slug, pierced, carry, lifted, h, flange, dies, punches, seen, leave, enter };
}

export function explosivePose(p: number) {
  const { yd, xa, xb, depth, t, charge } = F.EXPL;
  const at = F.expTl.at(p);
  const e = F.expTl.e(p, 'form');
  const blank = F.explosiveBlank(e);
  const half = (xb - xa) / 2;
  const R = (half * half + depth * depth) / (2 * depth);
  const a = Math.asin(half / R);
  const cav = arcPts(cx, yd + depth - R, R, Math.PI / 2 + a, Math.PI / 2 - a, 40);
  const shock = F.expTl.u(p, 'shock') * (yd - charge.y + 6);
  // the charge (or the pair of electrodes) is lowered into the water first
  const low = 74 * (1 - smooth(ramp(F.expTl.u(p, 'set-up'), 0, 0.8)));
  // gas bubble grows, then collapses
  const bub = at.name === 'shock' ? 18 * F.expTl.u(p, 'shock') : at.name === 'form' ? 18 + 12 * F.expTl.u(p, 'form') : at.name === 'settle' ? 30 * (1 - F.expTl.u(p, 'settle')) : 0;
  return { yd, xa, xb, depth, t, charge, at, e, blank, half, R, a, cav, shock, low, bub };
}
