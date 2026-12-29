/** Places and motion of the machining gallery (px of the drawings, progress p = 0..1), read by the 2D and the 3D view. */
import { arcPts, type Pt } from '../../core/geometry2d';
import { EASE, timeline } from '../../core/kinematics';
import { clamp, lerp } from '../../core/numeric';
import { P, TAU, mod } from '../../core/tech';

export const cy = 138;

export const frac = (u: number) => u - Math.floor(u);
/** Triangle wave 0…1…0 per unit (thread profile). */
export const tri = (u: number) => 1 - Math.abs(2 * frac(u) - 1);

export const PROF = { xa: 240, xb: 480, R0: 56 };
/** Finished profile radius. */
export function profileR(x: number): number {
  const u = clamp((x - PROF.xa) / (PROF.xb - PROF.xa), 0, 1);
  return 45 - 17 * Math.sin(Math.PI * u) ** 2 + 6 * Math.sin(2 * Math.PI * u) * u;
}

export const FORM = { xa: 280, w: 150, depth: 26, R0: 56 };
export function formDepth(x: number): number {
  const u = clamp((x - FORM.xa) / FORM.w, 0, 1);
  return FORM.depth * Math.max(0, Math.sin(Math.PI * u)) ** 1.4 * (0.7 + 0.3 * Math.cos(2 * Math.PI * (u - 0.35)));
}

export const tapTl = timeline([
  { name: 'tap in', share: 55, ease: EASE.linear },
  { name: 'reverse', share: 45, ease: EASE.linear },
]);
export const TAP = { cx: 250, top: 96, holeDepth: 164, rm: 28, rM: 37, pitch: 12, zMax: 128 };

export function tapFrame(p: number) {
  const { zMax, pitch } = TAP;
  const zIn = zMax * tapTl.u(p, 'tap in');
  const z = zIn - (zMax + 30) * tapTl.u(p, 'reverse');
  return { z, zCut: zIn, turns: z / pitch };
}

export const ENDM = { y: 132, rc: 30, xa: 92, xb: 480 };

export const SAW = { c: P(280, 164), r: 92, pitch: 13 };

export const shapeTl = timeline([
  { name: 'infeed', share: 12, ease: EASE.linear },
  { name: 'generate', share: 88, ease: EASE.linear },
]);
export const GSHAPE = { Cb: P(250, 168), Ng: 30, Nc: 12, rp: 104, ha: 7.5, hf: 9 };

export function gearShapeFrame(p: number) {
  const { Ng, Nc, rp, ha, hf } = GSHAPE;
  const rpc = (rp * Nc) / Ng;
  const infeed = shapeTl.u(p, 'infeed');
  const phiB = 2 * Math.PI * shapeTl.u(p, 'generate');
  const phiC = (-phiB * Ng) / Nc;
  return { rpc, infeed, phiB, phiC, centreDist: rp + rpc + (1 - infeed) * (ha + hf + 4) };
}

/** Involute-like tooth outline: base 0.5 pitch on the pitch circle, narrowing to the tip. */
export function involuteGear(c: Pt, N: number, rp: number, ha: number, hf: number, a0: number): Pt[] {
  const step = TAU / N;
  const out: Pt[] = [];
  const half = (r: number) => step * (0.25 - ((r - rp) / (ha + hf)) * 0.21);
  for (let i = 0; i < N; i++) {
    const a = a0 + i * step;
    for (const r of [rp - hf, rp - hf * 0.4, rp, rp + ha * 0.6, rp + ha]) out.push(P(c.x + r * Math.cos(a - half(r)), c.y + r * Math.sin(a - half(r))));
    for (const r of [rp + ha, rp + ha * 0.6, rp, rp - hf * 0.4, rp - hf]) out.push(P(c.x + r * Math.cos(a + half(r)), c.y + r * Math.sin(a + half(r))));
  }
  return out;
}

export const HOB = { cx: 230, rb: 98, yA: 92, yB: 226, nT: 30 };

export const VBM = { yTop: 110, yBot: 250, xi: 128, d: 13 };

export function profilingFrame(p: number) {
  const { xa, xb, R0 } = PROF;
  const xT = lerp(xb, xa, p);
  const R = (x: number) => (x >= xT && x >= xa && x <= xb ? profileR(x) : x > xb ? 50 : R0);
  const turns = 9 * p;
  const cutXs = Array.from({ length: 60 }, (_, i) => lerp(xT, xb, i / 59));
  return { xT, R, turns, cutXs };
}

export function formToolFrame(p: number) {
  const { xa, w, R0, depth } = FORM;
  const plunge = clamp(p / 0.84, 0, 1) * depth;
  const back = clamp((p - 0.88) / 0.12, 0, 1) * 26;
  const turns = 10 * p;
  const cut = (x: number) => Math.max(0, formDepth(x) - (depth - plunge));
  const R = (x: number) => (x > xa && x < xa + w ? R0 - cut(x) : R0);
  const xs = Array.from({ length: 81 }, (_, i) => xa + (w * i) / 80);
  const bar = [P(98, cy - R0), ...xs.map((x) => P(x, cy - R(x))), P(520, cy - R0)];
  const yT = cy + R0 - plunge + back;
  const tool = [...xs.map((x) => P(x, yT + depth - formDepth(x))), P(xa + w, yT + depth + 30), P(xa, yT + depth + 30)];
  const engaged = xs.filter((x) => cut(x) > 0.3).length / xs.length;
  return { plunge, back, turns, cut, R, xs, bar, yT, tool, engaged };
}

export function faceGroovingFrame(p: number) {
  const R0 = 66;
  const xF = 420;
  const r1 = 28;
  const r2 = 46;
  const D = 62;
  const z = clamp(p / 0.86, 0, 1) * D;
  const out = clamp((p - 0.9) / 0.1, 0, 1) * 80;
  const turns = 8 * p;
  const xT = xF - z + out;
  const fx = 648;
  return { R0, xF, r1, r2, D, z, out, turns, xT, fx };
}

export function knurlingFrame(p: number) {
  const R = 48;
  const rk = 17;
  const xa = 210;
  const xb = 450;
  const xT = lerp(xb, xa, p);
  const press = clamp(p / 0.05, 0, 1);
  const turns = 12 * p;
  const deg = turns * 360;
  const n = 34;
  return { R, rk, xa, xb, xT, press, turns, deg, n };
}

export function reamingFrame(p: number) {
  const cx = 250;
  const top = 116;
  const bot = 276;
  const r0 = 33;
  const r1 = 38;
  const z = clamp(p / 0.82, 0, 1) * (bot - top + 22);
  const back = clamp((p - 0.86) / 0.14, 0, 1) * (bot - top + 22);
  const yT = top + z - back;
  const cut = Math.min(bot, top + z);
  const turns = 5 * p;
  const ch = 10;
  return { cx, top, bot, r0, r1, z, back, yT, cut, turns, ch };
}

export function endMillFrame(p: number) {
  const { y, rc, xa, xb } = ENDM;
  const x = lerp(xa - rc - 2, xb - 70, p);
  const turns = 10 * p;
  const a0 = turns * TAU;
  const z = 4;
  const slot = x > xa - rc ? [P(xa, y - rc), P(Math.max(xa, x), y - rc), ...arcPts(x, y, rc, -Math.PI / 2, Math.PI / 2, 20).filter((q) => q.x >= xa), P(Math.max(xa, x), y + rc), P(xa, y + rc)] : [];
  return { x, turns, a0, z, slot };
}

export function arborFrame(p: number, kind: 'straddle' | 'slit') {
  const r = kind === 'straddle' ? 62 : 78;
  const d = kind === 'straddle' ? 34 : 52;
  const xa = 70;
  const xb = 400;
  const top = 196;
  const yC = top + d - r;
  const A = Math.sqrt(r * r - (r - d) ** 2);
  const x = lerp(xa - A - 4, xb + 6, p);
  const turns = 5 * p;
  const deg = -turns * 360;
  const surf: Pt[] = [];
  for (let i = 0; i <= 120; i++) {
    const q = lerp(xa, xb, i / 120);
    let y = top;
    if (q <= x) y = top + d;
    else if (q <= x + A) y = Math.min(top + d, yC + Math.sqrt(Math.max(0, r * r - (q - x) ** 2)));
    surf.push(P(q, y));
  }
  const nT = kind === 'straddle' ? 14 : 26;
  const sx = 618;
  const hw = 52;
  const sy = 196;
  const arb = sy + d - r;
  const cutters: [number, number][] = kind === 'straddle' ? [[-hw - 20, 24], [hw - 4, 24]] : [[-4, 8]];
  const collars: [number, number, number][] = kind === 'straddle' ? [[-hw + 4, 2 * hw - 8, 17], [-hw - 38, 18, 17], [hw + 20, 18, 17]] : [[-22, 18, 24], [4, 18, 24], [-62, 40, 17], [22, 40, 17]];
  const finished = kind === 'straddle' ? hw - 4 : 4;
  return { r, d, xa, xb, top, yC, A, x, turns, deg, surf, nT, sx, hw, sy, arb, cutters, collars, finished };
}

export function sawingFrame(p: number) {
  const { c, r } = SAW;
  const y = lerp(c.y - r - 6, c.y + r + 4, p); // tooth tips
  const v = p * 1500;
  const band = 15;
  const chord = Math.abs(y - c.y) < r ? 2 * Math.sqrt(r * r - (y - c.y) ** 2) : 0;
  const cutPts = chord > 0 ? arcPts(c.x, c.y, r, Math.PI + Math.asin((c.y - y) / r), TAU - Math.asin((c.y - y) / r), 40) : y > c.y ? arcPts(c.x, c.y, r, 0, TAU, 50) : [];
  return { y, v, band, chord, cutPts };
}

export function gearShapingFrame(p: number) {
  const { Cb, Ng, Nc, rp, ha, hf } = GSHAPE;
  const f = gearShapeFrame(p);
  const ra = rp + ha;
  const rf = rp - hf;
  const step = TAU / Ng;
  const depthOf = (k: number) => {
    const psi = k * step;
    const need = (TAU - psi) % TAU;
    if (need <= f.phiB + 1e-9 && f.infeed >= 1 - 1e-9) return 1;
    return k === 0 ? f.infeed : 0;
  };
  const blank: Pt[] = [];
  const nS = 720;
  for (let i = 0; i < nS; i++) {
    const th = (i / nS) * TAU;
    const k = Math.round(th / step) % Ng;
    const off = Math.abs(th - Math.round(th / step) * step);
    // space width: complement of the involute tooth
    const dd = depthOf(k);
    let r = ra;
    const halfAt = (rr: number) => step * (0.25 + ((rr - rp) / (ha + hf)) * 0.21);
    if (off < halfAt(ra)) {
      const rr = rp + ((off / step - 0.25) / 0.21) * (ha + hf);
      r = Math.max(ra - dd * (ra - rf), clamp(rr, rf, ra));
      if (dd <= 0) r = ra;
    }
    const a = th + f.phiB;
    blank.push(P(Cb.x + r * Math.cos(a), Cb.y + r * Math.sin(a)));
  }
  const Cc = P(Cb.x + f.centreDist, Cb.y);
  const cutter = involuteGear(Cc, Nc, f.rpc, hf - 0.5, ha + 1, f.phiC + Math.PI);
  const stroke = Math.sin(TAU * 40 * p);
  return { f, ra, rf, step, depthOf, blank, Cc, cutter, stroke };
}

export function hobbingFrame(p: number) {
  const { cx, rb, yA, yB, nT } = HOB;
  const yh = lerp(yA - 34, yB + 34, p);
  const phi = 1.5 * TAU * p;
  const yCut = clamp(yh, yA, yB);
  const hw = 36;
  const hl = 150;
  const hx = cx + rb * 0.1;
  const tilt = -5;
  const lead1 = 15;
  const adv = mod(phi * (nT / TAU) * lead1, lead1); // one thread passes per tooth
  return { yh, phi, yCut, hw, hl, hx, tilt, lead1, adv };
}

export function boringMillFrame(p: number) {
  const { yTop, yBot, xi, d } = VBM;
  const cx = 300;
  const y = lerp(yTop - 8, yBot, p);
  const ro = 190;
  const cutY = clamp(y, yTop, yBot);
  const turns = p * 5;
  const wall = (s: 1 | -1) => [P(cx + s * ro, yTop), P(cx + s * ro, yBot), P(cx + s * xi, yBot), ...(cutY < yBot ? [P(cx + s * xi, cutY), P(cx + s * (xi + d), cutY)] : [P(cx + s * (xi + d), yBot)]), P(cx + s * (xi + d), yTop)];
  const raw = (s: 1 | -1) => [P(cx + s * ro, yTop), P(cx + s * ro, yBot), P(cx + s * xi, yBot), P(cx + s * xi, yTop)];
  const tx = cx + xi + d;
  return { cx, y, ro, cutY, turns, wall, raw, tx };
}

export function holeVariantsFrame(p: number) {
  const f = Math.sin(Math.min(1, p / 0.62) * Math.PI * 0.5);
  const back = clamp((p - 0.72) / 0.28, 0, 1);
  const turns = p * 9;
  const top = 148;
  const bot = 262;
  const xs = [92, 236, 380, 524, 668];
  const W = 56;
  return { f, back, turns, top, bot, xs, W };
}

/** One of the five hole variants: section of the hole as cut so far, outline of the tool and height of its tip (f = feed 0..1, back = withdrawal). */
export function holeVariant(i: number, x: number, f: number, back: number): { hole: Pt[]; pts: Pt[]; y: number } {
  const top = 148;
  const bot = 262;
  const z = (d: number) => f * d;
  const up = -back * 90;
  if (i === 0) {
    const d = z(34);
    const y = top + d + up;
    return { y, hole: [P(x - 21, top), P(x + 21, top), P(x + 21, top + d), P(x + 10, top + d), P(x + 10, bot), P(x - 10, bot), P(x - 10, top + d), P(x - 21, top + d)], pts: [P(x - 21, y - 60), P(x + 21, y - 60), P(x + 21, y), P(x - 21, y)] };
  }
  if (i === 1) {
    const d = z(17);
    const y = top + d + 9 + up;
    return { y, hole: [P(x - 9 - d, top), P(x + 9 + d, top), P(x + 9, top + d), P(x + 9, bot), P(x - 9, bot), P(x - 9, top + d)], pts: [P(x - 30, y - 60), P(x + 30, y - 60), P(x + 30, y - 30), P(x, y), P(x - 30, y - 30)] };
  }
  if (i === 2) {
    const d = z(92);
    const y = top + d + up;
    const tip = top + d;
    const y2 = Math.max(top, tip - 46);
    return {
      y,
      hole: d > 0.5 ? [P(x - 18, top), P(x + 18, top), ...(tip - 46 > top ? [P(x + 18, y2 - 4), P(x + 11, y2)] : [P(x + 11, top)]), P(x + 11, Math.max(top, tip - 7)), P(x, tip), P(x - 11, Math.max(top, tip - 7)), ...(tip - 46 > top ? [P(x - 11, y2), P(x - 18, y2 - 4)] : [P(x - 11, top)])] : [],
      pts: [P(x - 18, y - 170), P(x + 18, y - 170), P(x + 18, y - 50), P(x + 11, y - 46), P(x + 11, y - 7), P(x, y), P(x - 11, y - 7), P(x - 11, y - 46), P(x - 18, y - 50)],
    };
  }
  if (i === 3) {
    const d = z(38);
    const y = top + d + up;
    const tip = top + d;
    const cone = Math.max(top, tip - 14);
    const r = Math.max(5, Math.min(20, 5 + (cone - top) * 0.577));
    return {
      y,
      hole: d > 0.5 ? [P(x - r, top), P(x + r, top), P(x + 5, cone), P(x + 5, Math.max(top, tip - 3)), P(x, tip), P(x - 5, Math.max(top, tip - 3)), P(x - 5, cone)] : [],
      pts: [P(x - 20, y - 120), P(x + 20, y - 120), P(x + 20, y - 40), P(x + 5, y - 14), P(x + 5, y - 3), P(x, y), P(x - 5, y - 3), P(x - 5, y - 14), P(x - 20, y - 40)],
    };
  }
  const d = z(104);
  const y = top + d + up * 1.35;
  return { y, hole: d > 0.5 ? [P(x - 11, top), P(x + 11, top), P(x + 11, top + d - 5), P(x + 4, top + d), P(x - 11, top + d - 7)] : [], pts: [P(x - 10.5, y - 190), P(x + 10.5, y - 190), P(x + 10.5, y - 5), P(x + 4, y), P(x - 10.5, y - 7)] };
}

export function formMillingFrame(p: number) {
  const xa = 60;
  const xb = 420;
  const top = 192;
  const r = 64;
  const d = 30;
  const yC = top + d - r;
  const A = Math.sqrt(r * r - (r - d) ** 2);
  const x = lerp(xa - A - 4, xb - 40, p);
  const turns = 4 * p;
  const surf: Pt[] = [];
  for (let i = 0; i <= 120; i++) {
    const q = lerp(xa, xb, i / 120);
    surf.push(P(q, q <= x ? top + d : q <= x + A ? Math.min(top + d, yC + Math.sqrt(Math.max(0, r * r - (q - x) ** 2))) : top));
  }
  return { xa, xb, top, r, d, yC, A, x, turns, surf };
}

export function rackGearFrame(p: number) {
  const nT = 6;
  const pitch = 46;
  const q = Math.min(nT - 1e-6, p * nT);
  const k = Math.floor(q);
  const u = q - k;
  const pass = clamp(u / 0.6, 0, 1);
  const idx = clamp((u - 0.72) / 0.28, 0, 1);
  const eIdx = idx * idx * (3 - 2 * idx);
  const h = 40;
  const top = 176;
  const x0 = 250; // cutter plane stays; the table indexes to the left
  const off = -(k + eIdx) * pitch;
  const xL = x0 - 70 + off;
  const len = pitch * nT + 84;
  const space = (x: number): Pt[] => [P(x - 15, top), P(x - 7, top + h), P(x + 7, top + h), P(x + 15, top)];
  const prof: Pt[] = [P(xL, top)];
  for (let i = 0; i < nT; i++) {
    const x = x0 + i * pitch + off;
    if (i < k || (i === k && pass >= 1)) prof.push(...space(x));
  }
  prof.push(P(xL + len, top), P(xL + len, top + 74), P(xL, top + 74));
  const r = 62;
  const lift = pass >= 1 ? 22 * Math.sin(Math.PI * clamp((u - 0.6) / 0.4, 0, 1)) : 0;
  const yTip = top + h - lift;
  const turns = p * 14;
  const c = P(632, 176);
  const N = 18;
  const step = TAU / N;
  const ra = 70;
  const hh = 18;
  const a0 = -Math.PI / 2 - (k + eIdx) * step;
  const yG = c.y - ra + hh - lift * 0.6;
  return { nT, pitch, q, k, u, pass, idx, eIdx, h, top, x0, off, xL, len, space, prof, r, lift, yTip, turns, c, N, step, ra, hh, a0, yG };
}
