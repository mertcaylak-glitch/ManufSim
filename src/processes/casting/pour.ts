/**
 * The pouring of the gravity processes on the drawn sheet: the flow of flow.ts in the mould of layout.ts. Both views take
 * the outlines of the running metal from here. Input and output in drawn px (y down); z = depth from the section plane.
 */
import type { Pt } from '../../core/geometry2d';
import { clamp, lerp } from '../../core/numeric';
import { P } from '../../core/tech';
import { simulatePour, type Pour, type PourGeometry } from './flow';
import type { gravityLayout, squeezeLayout, vacuumLayout } from './layout';
import { DEEP, halfDepth, ramp, type CastCtx } from './parts';

type Layout = ReturnType<typeof gravityLayout>;

const cache = new Map<string, Pour>();

/** Result of a pouring, calculated once for the same mould. */
function remember(key: string, mould: () => PourGeometry): Pour {
  const run = cache.get(key) ?? simulatePour(mould());
  cache.delete(key);
  cache.set(key, run); // most recent last
  if (cache.size > 6) cache.delete(cache.keys().next().value as string);
  return run;
}

/** The mould in mm, x from the left side of the part, heights above the parting plane. */
function geometry(c: CastCtx, L: Layout): PourGeometry {
  const { p, sol } = c;
  const { k, xC, cW, wMm, above, below, hl, core, wall, blind, top, xR, rW, zR0, hNeck, neck, xGate, hGate, hRun } = L;
  const disc = p.shape === 'cylinder' || p.shape === 'sphere';
  const R = wMm / 2;
  const depth = disc ? R : Math.min(DEEP, halfDepth(p, cW, k)) / k;
  const rc = core ? Math.min((cW - 2 * wall) / 2, 0.96 * (disc ? cW / 2 : Math.min(DEEP, halfDepth(p, cW, k)))) / k : 0;
  const mid = (above - below) / 2;
  const [xr, rr] = [(xR + rW / 2 - xC) / k, rW / 2 / k];
  const zTop = zR0 + p.Hriser;
  const n0 = (neck[0].x - xC) / k;
  const dN = Math.min(hNeck, rW * 0.4, depth * k) / k;
  const part = (x: number, y: number) => {
    if (p.shape === 'sphere') {
      const s = R * R - (x - R) ** 2 - y * y;
      return s > 0 ? { floor: mid - Math.sqrt(s), ceil: mid + Math.sqrt(s) } : undefined;
    }
    if (disc ? Math.hypot(x - R, y) > R : x < 0 || x > wMm || Math.abs(y) > depth) return undefined;
    return { floor: -below, ceil: above };
  };
  const at: PourGeometry['at'] = (x, y) => {
    const q = part(x, y);
    const riser = Math.hypot(x - xr, y) <= rr;
    if (q) {
      if (rc && Math.hypot(x - R, y) < rc) return blind ? { floor: q.floor, ceil: above - hl / k } : undefined;
      return top && riser ? { floor: q.floor, ceil: zTop } : q;
    }
    if (riser) return { floor: zR0, ceil: zTop };
    return !top && x >= n0 && x <= xr && Math.abs(y) <= dN ? { floor: -hNeck / k, ceil: 0 } : undefined;
  };
  const cored = rc > 0 && (!blind || above - hl / k < -hGate / k);
  return {
    x0: Math.min(0, xr - rr),
    x1: Math.max(wMm, xr + rr),
    depth: Math.max(depth, rr),
    at,
    gate: { x: (xGate - 1 - xC) / k, half: hRun / 2 / k, z0: -hGate / k, z1: 0 },
    stop: cored ? R - rc : wMm,
    tFill: sol.tFill,
    Q: sol.Q_cm3s * 1000,
    vMax: sol.vGate * 1000,
  };
}

export interface PourView {
  /** Height of the metal surface at a point of the part, neck or riser, and the floor below it. */
  top: (x: number, z: number) => number;
  floor: (x: number, z: number) => number;
  /** Centre line of the falling jet with its half thickness (across the path) and half depth. */
  jet: { x: number; y: number; t: number; half: number }[];
  drops: { x: number; y: number; z: number; r: number }[];
}

/** State of the running metal; undefined before the metal leaves the gate and after the mould is full. */
export function pourView(c: CastCtx, L: Layout): PourView | undefined {
  const { p, sol, tm } = c;
  if (!(tm.cavityRiseFrac > 0) || tm.solidPhase > 0) return undefined;
  const key = JSON.stringify([p.shape, p.a, p.b, p.cDim, p.Dcast, p.Vc, p.holeD, p.holeL, p.Driser, p.Hriser, p.riserType, L.k, L.hGate, L.hRun, sol.tFill, sol.Q_cm3s]);
  const run = remember(key, () => geometry(c, L));
  const s = run.state(tm.cavityRiseFrac);
  const { k, xC, yP } = L;
  const [X, Y] = [(x: number) => xC + x * k, (z: number) => yP - z * k];
  return {
    top: (x, z) => Y(s.level((x - xC) / k, z / k)),
    floor: (x, z) => Y(s.level((x - xC) / k, z / k) - s.depth((x - xC) / k, z / k)),
    jet: s.jet.map((q) => ({ x: X(q.x), y: Y(q.z), t: (q.t * k) / 2, half: q.half * k })),
    drops: s.drops.map((q) => ({ x: X(q.x), y: Y(q.z), z: q.y * k, r: Math.max(0.7, q.r * k) })),
  };
}

interface Pool {
  /** Axis, width and height of the cavity (px), its floor, scale. */
  x: number;
  w: number;
  h: number;
  yF: number;
  k: number;
  hole: number;
  /** Where the metal enters: x, radius (px), speed (mm/s); time of filling in s, state 0..1. */
  inlet: { x: number; r: number; w: number };
  T: number;
  u: number;
}

/** Open or closed cavity that is filled from one place in its middle, not through a gate. */
function poolView(c: CastCtx, q: Pool): PourView | undefined {
  if (!(q.u > 0) || c.tm.solidPhase > 0) return undefined;
  const { k } = q;
  const { shape } = c.p;
  const R = q.w / 2 / k;
  const H = q.h / k;
  const disc = shape === 'cylinder' || shape === 'sphere';
  const ball = shape === 'sphere' && c.p.castType !== 'squeeze';
  const depth = disc ? R : Math.min(DEEP, halfDepth(c.p, q.w, k)) / k;
  const rc = q.hole > 0 ? Math.min(q.hole / 2 / k, 0.96 * depth) : 0;
  const inlet = { x: (q.inlet.x - q.x) / k, r: q.inlet.r / k, w: q.inlet.w };
  const run = remember(JSON.stringify([shape, R, H, depth, rc, inlet, q.T]), () => ({
    x0: -R,
    x1: R,
    depth,
    at: (x, y) => {
      const r = Math.hypot(x, y);
      if (r < rc || (disc ? r > R : Math.abs(x) > R || Math.abs(y) > depth)) return undefined;
      if (!ball) return { floor: 0, ceil: H };
      const s = Math.sqrt(Math.max(0, R * R - r * r));
      return s > 0 ? { floor: R - s, ceil: R + s } : undefined;
    },
    gate: { x: inlet.x, half: inlet.r, z0: 0, z1: inlet.r },
    inlet,
    stop: R,
    tFill: q.T,
    Q: 1,
    vMax: q.inlet.w,
  }));
  const s = run.state(q.u);
  const [mx, mz] = [(x: number) => (x - q.x) / k, (z: number) => z / k];
  return {
    top: (x, z) => q.yF - s.level(mx(x), mz(z)) * k,
    floor: (x, z) => q.yF - (s.level(mx(x), mz(z)) - s.depth(mx(x), mz(z))) * k,
    jet: [],
    drops: s.drops.map((v) => ({ x: q.x + v.x * k, y: q.yF - v.z * k, z: v.y * k, r: Math.max(0.7, v.r * k) })),
  };
}

/** Squeeze casting: the metered melt falls from the ladle into the open die (in 2.5 s) and spreads. */
export function squeezePool(c: CastCtx, L: ReturnType<typeof squeezeLayout>): PourView | undefined {
  const { cx, w, hMelt, yF, yDie, k, hole, xPour, pourU } = L;
  return poolView(c, { x: cx, w, h: hMelt, yF, k, hole, inlet: { x: xPour, r: 5, w: Math.sqrt((2 * 9810 * (yF - yDie + 8)) / k) }, T: 2.5, u: pourU });
}

/** Vacuum casting: the melt wells up through the runner, spreads over the floor and rises calmly. */
export function vacuumPool(c: CastCtx, L: ReturnType<typeof vacuumLayout>): PourView | undefined {
  const { cp, cx, w, h, yCB, k, hole, dr, cavU, Dr } = L;
  const T = 0.8 * c.out('tFill');
  return poolView(c, { x: cp, w, h, yF: yCB, k, hole, inlet: { x: cx, r: dr / 2, w: Math.min(450, c.sol.Vcast / T / ((Math.PI / 4) * Dr ** 2)) }, T, u: cavU });
}

/** Outlines of the wet stretches between x0 and x1; `lid` = ceiling of this part of the mould, `floor` its bottom. */
export function wetRuns(x0: number, x1: number, top: (x: number) => number, floor: (x: number) => number, lid = -Infinity, step = 2): Pt[][] {
  const n = Math.max(4, Math.ceil((x1 - x0) / step));
  const out: Pt[][] = [];
  let up: Pt[] = [];
  let low: Pt[] = [];
  const close = () => { if (up.length > 1) out.push([...up, ...low.reverse()]); up = []; low = []; };
  for (let i = 0; i <= n; i++) {
    const x = lerp(x0, x1, i / n);
    const q = lerp(x0 + 0.01 * step, x1 - 0.01 * step, i / n);
    const [a, b] = [Math.max(lid, top(q)), floor(q)];
    if (Number.isFinite(a) && Number.isFinite(b) && b - a > 0.15) { up.push(P(x, a)); low.push(P(x, b)); } else close();
  }
  close();
  return out;
}

/** The jet as an outline in the section. */
export function jetOutline(jet: PourView['jet']): Pt[] {
  if (jet.length < 2) return [];
  const side = (s: number) => jet.map((q, i) => {
    const [a, b] = [jet[Math.max(0, i - 1)], jet[Math.min(jet.length - 1, i + 1)]];
    const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    return P(q.x + (s * q.t * (b.y - a.y)) / l, q.y - (s * q.t * (b.x - a.x)) / l);
  });
  return [...side(1), ...side(-1).reverse()];
}

export interface GatingMetal {
  basin?: Pt[];
  sprue?: Pt[];
  well?: Pt[];
  /** Runner and gate. */
  runner?: Pt[];
}

/**
 * Metal in basin, sprue, well, runner and gate. The front falls down the sprue faster and faster (the taper keeps the bore
 * full behind it), turns in the well and runs along the runner with a round nose.
 */
export function gatingMetal(L: Layout): GatingMetal {
  const { pour, xs, bw, yTop, ySp, yP, hRun, hGate, xGate, D2, spr } = L;
  if (pour <= 0.003) return {};
  const out: GatingMetal = {};
  const fillB = Math.sqrt(ramp(pour, 0.003, 0.05));
  const w = (y: number) => lerp(bw / 2 - 1.5, bw / 2 - 4.4, clamp((y - yTop) / (ySp - yTop), 0, 1));
  const yb = lerp(ySp, yTop, fillB);
  out.basin = [P(xs - w(yb), yb), P(xs + w(yb), yb), P(xs + w(ySp), ySp), P(xs - w(ySp), ySp)];
  // free fall from the speed at the sprue top to that at the choke: s ∝ v₁t + ½gt²
  const u = ramp(pour, 0.012, 0.085);
  if (u > 0) {
    const r = clamp(Math.sqrt(L.h1 / L.h2), 0.05, 1);
    const s = (r * u + ((1 - r) / 2) * u * u) / (r + (1 - r) / 2);
    const tip = lerp(ySp, yP + 1, s);
    const len = u < 1 ? Math.min(tip - ySp, 26) : 0;
    const bore = (y: number) => { let i = 1; while (i < spr.length - 1 && spr[i].y < y) i++; const [a, b] = [spr[i - 1], spr[i]]; return lerp(a.r, b.r, clamp((y - a.y) / Math.max(1e-6, b.y - a.y), 0, 1)); };
    const ys = Array.from({ length: 25 }, (_, i) => lerp(ySp, tip, 1 - (1 - i / 24) ** 1.5));
    const half = ys.map((y) => bore(y) * (len > 0.5 && y > tip - len ? Math.sqrt(Math.max(0, 1 - ((y - tip + len) / len) ** 2)) : 1));
    if (tip - ySp > 0.5) out.sprue = [...ys.map((y, i) => P(xs - half[i], y)), ...ys.map((y, i) => P(xs + half[i], y)).reverse()];
  }
  const rWell = D2 / 2 + 5;
  const yWell = yP + hRun + 7;
  const uw = Math.sqrt(ramp(pour, 0.083, 0.1));
  if (uw > 0) out.well = [P(xs - rWell, lerp(yWell, yP, uw)), P(xs + rWell, lerp(yWell, yP, uw)), P(xs + rWell, yWell), P(xs - rWell, yWell)];
  const ur = ramp(pour, 0.094, 0.14);
  if (ur > 0) {
    // channel with its narrowing gate; the nose is ahead at the floor
    const x0 = xs + rWell;
    const bottom = (x: number) => yP + lerp(hRun, hGate, clamp((x - (xGate - 14)) / 14, 0, 1));
    if (ur >= 1) out.runner = [P(x0, yP), P(xGate, yP), P(xGate, yP + hGate), P(Math.max(x0, xGate - 14), yP + hRun), P(x0, yP + hRun)];
    else {
      const xe = lerp(x0, xGate, ur);
      const len = Math.min(xe - x0, hRun * 1.6);
      const n = 16;
      const xsN = Array.from({ length: n + 1 }, (_, i) => (i === 0 ? x0 : xe - len + len * Math.sin((i / n) * (Math.PI / 2))));
      const top = (x: number) => { const v = clamp((x - (xe - len)) / Math.max(1e-6, len), 0, 1); const b = bottom(x); return b - (b - yP) * (0.55 + 0.45 * ur * (1 - v)) * Math.sqrt(Math.max(0, 1 - v * v)); };
      out.runner = [...xsN.map((x) => P(x, x <= xe - len ? Math.min(top(x), yP + hRun * 0.45 * (1 - ur)) : top(x))), ...xsN.map((x) => P(x, bottom(x))).reverse()];
    }
  }
  return out;
}
