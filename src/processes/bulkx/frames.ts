/** Places and motion of the bulk-forming gallery (px of the drawings, progress p = 0..1), read by the 2D and the 3D view. */
import type { Pt } from '../../core/geometry2d';
import { flowMap, spinDeg } from '../../core/kinematics';
import { clamp, lerp } from '../../core/numeric';
import { mirrorY, rect } from '../../core/shapes';
import { P, TAU, bite, mod, symmetric } from '../../core/tech';

export const cy = 160;

/** Engraving depth 0..1 over the half width u = 0 (centre) … 1 (rim). */
export function relief(u: number): number {
  const b = (c: number, w: number, h: number) => h * clamp(1.25 * (1 - Math.abs(u - c) / w), 0, 1);
  return Math.max(b(0.93, 0.07, 1), b(0.0, 0.12, 0.85), b(0.24, 0.07, 0.6), b(0.42, 0.06, 0.9), b(0.56, 0.05, 0.55), b(0.74, 0.07, 0.75));
}

/**
 * Strip of length L0 and thickness hi that runs through a gap at x = xr in direction d; s = way of the rolls' entry side in px.
 * Volume is conserved: front, tail and everything between them move with h·v = const, so the tail leaves with thickness ho as well.
 */
export function passStrip(xr: number, yc: number, hi: number, ho: number, R: number, L0: number, s: number, d: 1 | -1): Pt[] {
  const b = bite(xr, yc, hi / 2, ho / 2, R, 12);
  const n = 24;
  const dx = (xr - b.xEntry) / n;
  // volume per unit width inside the arc up to each of its stations
  const vol = [0];
  for (let i = 0; i < n; i++) vol.push(vol[i] + 2 * b.half(b.xEntry + (i + 0.5) * dx) * dx);
  const vArc = vol[n];
  const V = hi * L0;
  const at = (v: number) => {
    const i = Math.min(n - 1, Math.max(0, vol.findIndex((q) => q > v) - 1));
    return b.xEntry + (i + clamp((v - vol[i]) / (vol[i + 1] - vol[i]), 0, 1)) * dx;
  };
  // a point of the strip that has run v (volume) past the entry plane
  const where = (v: number) => (v <= 0 ? b.xEntry + v / hi : v < vArc ? at(v) : xr + (v - vArc) / ho);
  const front = where(s * hi);
  const tail = where(s * hi - V);
  const xs = [tail, ...Array.from({ length: n + 1 }, (_, i) => b.xEntry + i * dx).filter((x) => x > tail + 1e-6 && x < front - 1e-6), front];
  const pts = symmetric(xs.map((x) => P(x, yc - b.half(x))), yc);
  return d > 0 ? pts : pts.map((q) => P(2 * xr - q.x, q.y));
}

export function swagingFrame(p: number) {
  const ro0 = 34;
  const ri0 = 21;
  const ro1 = 25;
  const rm = 15; // mandrel
  const xa = 215; // die cone starts
  const xb = 300; // land starts
  const xc = 352; // die exit
  const a0 = ro0 ** 2 - ri0 ** 2;
  const a1 = ro1 ** 2 - rm ** 2;
  const lam = a0 / a1;
  const ro = (x: number) => (x <= xa ? ro0 : x >= xb ? ro1 : lerp(ro0, ro1, (x - xa) / (xb - xa)));
  const ri = (x: number) => (x <= xa ? ri0 : x >= xb ? rm : lerp(ri0, rm, (x - xa) / (xb - xa)));
  const pts = Array.from({ length: 13 }, (_, i) => {
    const x = lerp(xa, xb, i / 12);
    return { x, a: ro(x) ** 2 - ri(x) ** 2 };
  });
  const map = flowMap({ pts });
  const feed = p * 92;
  const xTail = 34 + feed;
  const xNose = map.x(feed + map.q(xc + 6));

  // spindle: 4 dies, 12 rollers → 12 blows per relative turn; dies close when the backers ride over the rollers
  const nRoll = 12;
  const theta = p * TAU * 2;
  const open = 4.2 * 0.5 * (1 - Math.cos(nRoll * theta));
  const xs = [xTail, ...pts.map((q) => q.x).filter((x) => x > xTail), xc, xNose];
  const up = [...xs.map((x) => P(x, cy - ro(x))), ...xs.map((x) => P(x, cy - ri(x))).reverse()];
  const dieTop = [P(xa - 18, cy - ro0 - 14), P(xa, cy - ro0), P(xb, cy - ro1), P(xc, cy - ro1), P(xc + 10, cy - ro1 - 8), P(xc + 10, cy - 92), P(xa - 18, cy - 92)].map((q) => P(q.x, q.y - open));
  const backer = rect(xa - 2, cy - 112 - open, 138, 20);
  return { ro0, ri0, ro1, rm, xa, xb, xc, a0, a1, lam, ro, ri, pts, map, feed, xTail, xNose, nRoll, theta, open, xs, up, dieTop, backer };
}

export function rollForgingFrame(p: number) {
  const xr = 400;
  const C = 88; // half distance of the roll axes
  const h0 = 44;
  const S = 190; // rolled length (arc of the segments)
  const hAt = (s: number) => (s < 12 ? lerp(h0, 34, s / 12) : lerp(34, 16, (s - 12) / (S - 12)));
  const inserted = clamp(p / 0.14, 0, 1);
  const s = clamp((p - 0.14) / 0.72, 0, 1) * S;
  const out = clamp((p - 0.86) / 0.14, 0, 1);
  // consumed entry length ∫h/h0 ds
  const N = 60;
  let used = 0;
  let total = 0;
  for (let i = 0; i < N; i++) {
    const sm = ((i + 0.5) * S) / N;
    const d = (hAt(sm) / h0) * (S / N);
    total += d;
    if (sm < s) used += d;
  }
  const tail = 26;
  const rem = total - used + tail;
  const L0 = 150;
  const dx = -(1 - inserted) * 190 - out * 60;
  const Rm = C - 13;
  const xJ = xr - s + dx; // joint between the original bar and the rolled part
  const top: Pt[] = [P(xJ - L0, cy - h0 / 2), P(xJ, cy - h0 / 2)];
  for (let i = 0; i <= 40; i++) {
    const q = (s * i) / 40;
    top.push(P(xr - s + q + dx, cy - hAt(q) / 2));
  }
  const hn = hAt(s);
  // right of the roll axes the stock lies on the arriving segment surface up to the entry height
  if (s > 0) {
    let vBite = 0;
    let x1 = xr;
    let y1 = hn / 2;
    for (let i = 1; i <= 40; i++) {
      const q = s + i * 1.5;
      const a = (q - s) / Rm;
      const R = C - hAt(Math.min(q, S)) / 2;
      const x = xr + R * Math.sin(a);
      const y = Math.min(h0 / 2, C - R * Math.cos(a));
      vBite += (x - x1) * (y + y1);
      x1 = x;
      y1 = y;
      top.push(P(x + dx, cy - y));
      if (y >= h0 / 2) break;
    }
    top.push(P(x1 + Math.max(0, rem - vBite / h0) + dx, cy - h0 / 2));
  } else if (rem > 0.5) top.push(P(xr + dx, cy - h0 / 2), P(xr + rem + dx, cy - h0 / 2));
  const bar = symmetric(top, cy);
  const r0 = 50;
  const spinS = s + out * 60 - (1 - inserted) * 60;
  const rolling = s > 0 && s < S;
  return { xr, C, h0, S, hAt, inserted, s, out, N, used, total, tail, rem, L0, dx, Rm, xJ, top, hn, bar, r0, spinS, rolling };
}

export function skewRollingFrame(p: number) {
  const r0 = 27;
  const x0 = 190;
  const cells = 7; // grooves engaged
  // cell q (0 entry … cells exit): profile r = r0·√(1 − |ξ|ⁿ), n from a cylinder to n = 2 (sphere); length from volume
  const nAt = (q: number) => 2 + 26 * Math.pow(1 - clamp(q / (cells - 0.8), 0, 1), 2.6);
  const p0 = (4 / 3) * r0; // bar length per ball: π r0² p0 = 4/3 π r0³
  const lenAt = (q: number) => (p0 * (nAt(q) + 1)) / nAt(q);
  const gapAt = (q: number) => 4 * clamp((q - 1.2) / 4, 0, 1);
  const adv = p * 9;
  const fr = mod(adv, 1);
  // positions of the cell centres at phase fr
  const X = (q: number) => {
    let x = x0;
    const N = 40;
    for (let i = 0; i < N; i++) {
      const qm = ((i + 0.5) * q) / N;
      x += ((lenAt(qm) + gapAt(qm)) * q) / N;
    }
    return x;
  };
  const xEnd = X(cells);
  const rollTop: Pt[] = [];
  const ballXs: number[] = [];
  const cellsDrawn: { xm: number; a: number; n: number; q: number }[] = [];
  for (let k = 0; k <= cells + 3; k++) {
    const q = k - 1 + fr;
    const qq = Math.max(0, q + 0.5);
    const xm = X(qq);
    if (q < -0.5) continue;
    const n = nAt(qq);
    cellsDrawn.push({ xm, a: lenAt(qq) / 2, n, q: qq });
  }
  const barPts: Pt[] = [P(20, cy - r0), P(Math.max(21, (cellsDrawn[0]?.xm ?? x0) - (cellsDrawn[0]?.a ?? 0)), cy - r0)];
  for (const c of cellsDrawn) {
    const pts: Pt[] = [];
    for (let i = 0; i <= 22; i++) {
      const xi = -1 + (2 * i) / 22;
      pts.push(P(c.xm + xi * c.a, cy - r0 * Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(xi), c.n)))));
    }
    if (c.q < cells - 0.8) {
      const neck = r0 * clamp(1 - c.q / (cells - 1.6), 0.06, 1);
      barPts.push(...pts.map((v) => P(v.x, Math.min(v.y, cy - neck))));
    } else {
      ballXs.push(c.xm);
    }
    if (c.q > 0.4 && c.q < cells) rollTop.push(...pts.map((v) => P(v.x, v.y)));
  }
  const xa = rollTop[0]?.x ?? x0;
  const xz = rollTop[rollTop.length - 1]?.x ?? xEnd;
  const ang = adv * 180;
  return { r0, x0, cells, nAt, p0, lenAt, gapAt, adv, fr, X, xEnd, rollTop, ballXs, cellsDrawn, barPts, xa, xz, ang };
}

export function coiningFrame(p: number) {
  const x0 = 300;
  const R = 150;
  const A = 12; // engraving depth (enlarged)
  const yB = 190; // mid-plane of the coin is kept at yM
  const approach = clamp(p / 0.2, 0, 1);
  const press = clamp((p - 0.2) / 0.6, 0, 1);
  const lift = clamp((p - 0.86) / 0.14, 0, 1);
  const r0 = R * 0.93;
  const N = 120;
  const us = Array.from({ length: N + 1 }, (_, i) => i / N);
  // axisymmetric volume of one half (above the mid-plane): ∫ z·u du
  const vol = (z: (u: number) => number) => us.slice(1).reduce((s, u, i) => s + ((z(u) + z(us[i])) / 2) * ((u + us[i]) / 2) * (u - us[i]), 0);
  const gEnd = 13; // half-gap between the die lands at the end
  const Vh = vol((u) => gEnd + A * relief(u)); // the filled coin
  const hBlank = (2 * Vh) / (r0 / R) ** 2 / 1; // blank half height with radius r0 (V = h·u²/2)
  const g0 = hBlank;
  const g = lerp(g0, gEnd, press);
  // the blank first spreads to the collar, then the surface rises into the engraving up to level c
  const rNow = Math.min(1, (r0 / R) * Math.sqrt(hBlank / g));
  let lo = g;
  let hi = g + A + 0.01;
  for (let i = 0; i < 30; i++) {
    const c = (lo + hi) / 2;
    if (vol((u) => (u > rNow ? 0 : Math.min(g + A * relief(u), c))) < Vh) lo = c;
    else hi = c;
  }
  const c = (lo + hi) / 2;
  const z = (u: number) => Math.min(g + A * relief(u), c);
  const fill = clamp((c - g) / A, 0, 1);
  const yM = yB - 20;
  const prof = us.filter((u) => u <= rNow + 1e-9).map((u) => ({ u, z: z(u) }));
  const right = prof.map((q) => P(x0 + q.u * R, yM - q.z));
  right.push(P(x0 + rNow * R, yM - z(rNow)));
  const upper = [...right.map((q) => P(2 * x0 - q.x, q.y)).reverse(), ...right];
  const coin = [...upper, ...upper.map((q) => P(q.x, 2 * yM - q.y)).reverse()];
  const dy = (1 - approach) * 46 + lift * 50;
  const face = us.map((u) => P(x0 + u * R, yM - g - A * relief(u) - dy));
  const faceFull = [...face.map((q) => P(2 * x0 - q.x, q.y)).reverse(), ...face];
  const dieTop = [...faceFull, P(x0 + R, 40 - dy + 10), P(x0 - R, 40 - dy + 10)];
  const faceB = us.map((u) => P(x0 + u * R, yM + g + A * relief(u)));
  const faceBFull = [...faceB.map((q) => P(2 * x0 - q.x, q.y)).reverse(), ...faceB];
  const dieBot = [...faceBFull, P(x0 + R, 284), P(x0 - R, 284)];
  const pY = press <= 0 ? 0 : 1 + 0.6 * press + 4 * fill ** 2;
  return { x0, R, A, yB, approach, press, lift, r0, N, us, vol, gEnd, Vh, hBlank, g0, g, rNow, lo, hi, c, z, fill, yM, prof, right, upper, coin, dy, face, faceFull, dieTop, faceB, faceBFull, dieBot, pY };
}

export function coggingFrame(p: number) {
  const xd = 350;
  const b = 74; // die width
  const h0 = 84;
  const h1 = 56;
  const spread = 0.3; // coefficient of spread: ln(w1/w0) = S·ln(h0/h1)
  const lam = Math.pow(h0 / h1, 1 - spread);
  const m = b / lam; // virgin length taken per bite
  const bites = 6;
  const q = Math.min(bites - 1e-6, p * bites);
  const i = Math.floor(q);
  const u = q - i;
  const squeeze = clamp((u - 0.22) / 0.4, 0, 1);
  const feedU = clamp(u / 0.22, 0, 1) ** 2 * (3 - 2 * clamp(u / 0.22, 0, 1));
  const openU = clamp((u - 0.66) / 0.2, 0, 1);
  const h = lerp(h0, h1, squeeze);
  const lamNow = Math.pow(h0 / h, 1 - spread);
  const xr = xd + b / 2;
  const xl = xd - b / 2;
  // boundary between forged and virgin stock; feed moves everything left by m before each bite
  const feedShift = i === 0 ? 0 : (1 - feedU) * m;
  const xB = xr - m * lamNow + feedShift; // current zone left boundary
  const xZoneR = xr + feedShift;
  const forgedLen = i * b;
  const head = 34;
  const virgin = 330 - i * m;
  const s = 7;
  const top: Pt[] = [];
  // both dies indent the bar: its axis sinks during the stroke, the manipulator lifts it again before the next bite
  const yb = cy + h0 / 2; // face of the lower die
  const ya = yb - (squeeze < 1 ? h : lerp(h1, h0, openU)) / 2;
  const T = (x: number, hh: number) => P(x, ya - hh / 2);
  top.push(T(xB - forgedLen - head, h0));
  if (i > 0) top.push(T(xB - forgedLen - s, h0), T(xB - forgedLen, h1), T(xB, h1));
  if (squeeze > 0) top.push(T(xB + (i > 0 ? 0 : -s), i > 0 ? h1 : h0), T(xB, h), T(xZoneR, h), T(xZoneR + s, h0));
  else top.push(T(xB + s, h0));
  top.push(T(xZoneR + virgin, h0));
  const bar = [...top, ...mirrorY(top, ya).reverse()];
  const yTool = squeeze > 0 && openU === 0 ? yb - h : yb - h0 - 26 * (squeeze >= 1 ? openU : 1 - clamp((u - 0.12) / 0.1, 0, 1)) - (squeeze >= 1 ? -(h0 - h1) * (1 - openU) : 0);
  const w0 = 52;
  const w1 = w0 * Math.pow(h0 / h1, spread);
  return { xd, b, h0, h1, spread, lam, m, bites, q, i, u, squeeze, feedU, openU, h, lamNow, xr, xl, feedShift, xB, xZoneR, forgedLen, head, virgin, s, top, yb, ya, T, bar, yTool, w0, w1 };
}

export function threeHighFrame(p: number) {
  const xr = 380;
  const R = 44;
  const h0 = 26;
  const h1 = 18;
  const h2 = 12;
  const L0 = 150;
  const L1 = (L0 * h0) / h1;
  const yMid = 160;
  const y1 = yMid - R - h1 / 2;
  const y2 = yMid + R + h2 / 2;
  const run = 90;
  const u1 = clamp(p / 0.42, 0, 1);
  const uT = clamp((p - 0.42) / 0.14, 0, 1);
  const u2 = clamp((p - 0.56) / 0.44, 0, 1);
  // bar leads in, is rolled, then runs out on the table
  const strip1 = (u: number) => {
    return passStrip(xr, y1, h0, h1, R, L0, u * (L0 + run * 2) - run, 1);
  };
  const strip2 = (u: number) => {
    return passStrip(xr, y2, h1, h2, R, L1, u * (L1 + run * 1.4) - 60, -1);
  };
  const end1 = strip1(1);
  const start2 = strip2(0);
  const x1 = Math.max(...end1.map((q) => q.x));
  const x2 = Math.max(...start2.map((q) => q.x));
  let bar: Pt[];
  if (p < 0.42) bar = strip1(u1);
  else if (p < 0.56) {
    const e = uT * uT * (3 - 2 * uT);
    const xa = lerp(x1, x2, e);
    const yy = lerp(y1, y2, e);
    bar = rect(xa - L1, yy - h1 / 2, L1, h1);
  } else bar = strip2(u2);
  const spinPx = p * 900;
  const aTop = spinDeg(spinPx, R, P(0, R), P(1, 0));
  const aMid = spinDeg(spinPx, R, P(0, -R), P(1, 0));
  const tableR = p < 0.42 ? y1 + h1 / 2 : p < 0.56 ? lerp(y1 + h1 / 2, y2 + h1 / 2, uT * uT * (3 - 2 * uT)) : y2 + h1 / 2;
  const tableL = p < 0.5 ? y1 + h0 / 2 : lerp(y1 + h0 / 2, y2 + h2 / 2, clamp((p - 0.5) / 0.1, 0, 1));
  return { xr, R, h0, h1, h2, L0, L1, yMid, y1, y2, run, u1, uT, u2, strip1, strip2, end1, start2, x1, x2, bar, spinPx, aTop, aMid, tableR, tableL };
}

export function planetaryFrame(p: number) {
  const xr = 420;
  const Rb = 56;
  const rw = 9;
  const Re = Rb + 2 * rw;
  const h0 = 60;
  const h1 = 12;
  const b = bite(xr, cy, h0 / 2, h1 / 2, Re, 26);
  const map = flowMap({ pts: b.top.map((q) => ({ x: q.x, a: 2 * (cy - q.y) })) });
  const feed = p * 62;
  const xNose = 728;
  const out = symmetric([P(20, cy - h0 / 2), ...b.top, P(xNose, cy - h1 / 2)], cy);
  const n = 18;
  const thB = p * TAU * 1.6; // backing roll rotation
  const thC = (thB * Rb) / (2 * (Rb + rw)); // cage: planets roll between the backing roll and the slab
  const spin = (thC * (Re - rw)) / rw;
  const Rf = 34;
  const aF = spinDeg(feed, Rf, P(0, Rf), P(1, 0));
  return { xr, Rb, rw, Re, h0, h1, b, map, feed, xNose, out, n, thB, thC, spin, Rf, aF };
}

export function tubeRollingFrame(p: number) {
  const xr = 330;
  const ro0 = 40;
  const ri0 = 25;
  const ro1 = 31;
  const rm = 21;
  const R = 74;
  const b = bite(xr, cy, ro0, ro1, R, 20);
  const ri = (x: number) => (x <= b.xEntry ? ri0 : x >= xr ? rm : lerp(ri0, rm, clamp((x - b.xEntry) / ((xr - b.xEntry) * 0.45), 0, 1)));
  const map = flowMap({ pts: b.top.map((q) => ({ x: q.x, a: (cy - q.y) ** 2 - ri(q.x) ** 2 })) });
  const lam = (ro0 ** 2 - ri0 ** 2) / (ro1 ** 2 - rm ** 2);
  const feed = p * 92;
  const xTail = 28 + feed;
  const xNose = map.x(feed + map.q(xr + 14));
  const xs = [xTail, ...b.top.map((q) => q.x), xNose];
  const up = [...xs.map((x) => P(x, cy - b.half(x))), ...xs.map((x) => P(x, cy - ri(x))).reverse()];
  const sRoll = feed * lam * 0.97;
  const a = spinDeg(sRoll, R, P(0, R), P(1, 0));
  return { xr, ro0, ri0, ro1, rm, R, b, ri, map, lam, feed, xTail, xNose, xs, up, sRoll, a };
}

export function portholeFrame(p: number) {
  const Rc = 64;
  const xF = 300; // bridge face
  const xP = 366; // end of the ports
  const xW = 408; // end of the weld chamber
  const xL = 422; // die land exit
  const ro = 30;
  const rm = 19;
  const pi0 = 24; // port inner radius
  const po0 = 54;
  const ratio = (Rc * Rc) / (ro * ro - rm * rm);
  const push = p * 46;
  const xRam = 110 + push;
  const front = xL + 4 + push * ratio;
  const outer = (x: number) => (x <= xF ? Rc : x <= xP ? po0 : x <= xW - 8 ? 50 : x <= xW ? lerp(50, ro, (x - xW + 8) / 8) : ro);
  const inner = (x: number) => (x <= xF ? 0 : x <= xP ? pi0 : rm);
  const billet = [P(xRam, cy - Rc), P(xF, cy - Rc), P(xF, cy - po0), P(xP, cy - po0), P(xP, cy - 50), P(xW - 8, cy - 50), P(xW, cy - ro), P(front, cy - ro), P(front, cy - rm), P(xP + 8, cy - rm), P(xP, cy - pi0), P(xF, cy - pi0), P(xF - 12, cy), P(xRam, cy)];
  const full = [...billet, ...mirrorY(billet, cy).reverse()];
  const xsA = [xRam - push, xF - 14, xF, xP, xP + 6, xW - 8, xW, xL];
  const map = flowMap({ pts: xsA.map((x) => ({ x, a: outer(x) ** 2 - inner(x) ** 2 || Rc * Rc })) });
  const dieHalf = [P(xF, cy - Rc - 34), P(xL + 26, cy - Rc - 34), P(xL + 26, cy - ro - 10), P(xL, cy - ro), P(xW, cy - ro), P(xW - 8, cy - 50), P(xP, cy - 50), P(xP, cy - po0), P(xF, cy - po0)];
  const mandrel = [P(xF - 12, cy), P(xF, cy - pi0), P(xP, cy - pi0), P(xP + 8, cy - rm), P(xL + 2, cy - rm), P(xL + 2, cy + rm), P(xP + 8, cy + rm), P(xP, cy + pi0), P(xF, cy + pi0)];
  return { Rc, xF, xP, xW, xL, ro, rm, pi0, po0, ratio, push, xRam, front, outer, inner, billet, full, xsA, map, dieHalf, mandrel };
}

export function bundleDrawingFrame(p: number) {
  const R0 = 46;
  const R1 = 33;
  const xa = 300;
  const xb = 384;
  const xLand = 408;
  const f = (x: number) => (x <= xa ? 1 : x >= xb ? R1 / R0 : lerp(1, R1 / R0, (x - xa) / (xb - xa)));
  const pts = Array.from({ length: 13 }, (_, i) => {
    const x = lerp(xa, xb, i / 12);
    return { x, a: f(x) ** 2 };
  });
  const map = flowMap({ pts });
  const lam = (R0 / R1) ** 2;
  const feed = p * 120;
  const xT = 16;
  const xN = 432 + feed * lam; // the gripper runs with the bundle: exit speed = feed speed · λ
  const xs = [xT, ...pts.map((q) => q.x), xLand, xN];
  const outer = symmetric(xs.map((x) => P(x, cy - R0 * f(x))), cy);
  const fil = [-0.72, -0.36, 0, 0.36, 0.72];
  const rf = 0.145; // filament radius / R0
  const die = [P(xa - 34, cy - R0 - 22), P(xa, cy - R0), P(xb, cy - R1), P(xLand, cy - R1), P(xLand + 22, cy - R1 - 16), P(xLand + 22, cy - 92), P(xa - 34, cy - 92)];
  const holder = [P(xa - 34, cy - 92), P(xLand + 22, cy - 92), P(xLand + 22, cy - 118), P(xa - 34, cy - 118)];
  return { R0, R1, xa, xb, xLand, f, pts, map, lam, feed, xT, xN, xs, outer, fil, rf, die, holder };
}
