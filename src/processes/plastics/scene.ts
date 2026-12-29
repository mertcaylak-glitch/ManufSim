/**
 * Motion and material geometry of the polymer processes (pure, tested in frame.test.ts). Every blank that only
 * changes shape (parison, thermoformed sheet, compression charge) keeps its volume; wall temperatures come from
 * one-dimensional conduction, the same model as the formula t_cool = 0.18 s²/α.
 */
import { arcPts, type Pt } from '../../core/geometry2d';
import { EASE, timeline } from '../../core/kinematics';
import { clamp, lerp } from '../../core/numeric';

const P = (x: number, y: number): Pt => ({ x, y });

// ───────────────────────────── conduction through the wall ─────────────────────────────

/** Unaccomplished temperature (T − T_w)/(T₀ − T_w) at x/s = ξ in a plate chilled on both faces, Fo = αt/s². */
export function plateTheta(xi: number, Fo: number): number {
  if (Fo <= 0) return xi <= 0 || xi >= 1 ? 0 : 1;
  let s = 0;
  for (let n = 1; n < 40; n += 2) s += ((4 / Math.PI) * Math.sin(n * Math.PI * xi) * Math.exp(-n * n * Math.PI * Math.PI * Fo)) / n;
  return clamp(s, 0, 1);
}

/** Fourier number of the cooling formula t_cool = 0.18 s²/α. */
export const FO_COOL = 0.18;

export interface WallModel {
  /** Melt (or charge) and mould-wall temperature, °C. */
  T0: number;
  Tw: number;
  /** Centre temperature at the end of t_cool. */
  Tend: number;
  /** Temperature below which the wall carries load. */
  Tsolid: number;
  /** Thermosets and rubbers: the mould heats the wall. */
  heating: boolean;
}

/**
 * Temperatures that agree with t_cool = 0.18 s²/α: the mould temperature is the one for which the mid-plane
 * reaches the ejection temperature exactly at t_cool.
 */
export function wallModel(poly: { Tg: number; Tproc: number; Teject: number; kind: string }, Tm: number): WallModel {
  const th = plateTheta(0.5, FO_COOL);
  if (!poly.kind.startsWith('thermoplastic')) {
    const T0 = Math.min(95, poly.Tproc - 40);
    return { T0, Tw: poly.Tproc, Tend: poly.Tproc + (T0 - poly.Tproc) * th, Tsolid: poly.Tproc - 20, heating: true };
  }
  const Tw = (poly.Teject - th * poly.Tproc) / (1 - th);
  return { T0: poly.Tproc, Tw, Tend: poly.Teject, Tsolid: poly.kind === 'thermoplastic_amorphous' ? poly.Tg + 30 : Math.min(Tm, poly.Tproc - 10), heating: false };
}

/** Blow moulding and thermoforming: only one face of the wall touches the cold mould, the other one is the middle of a wall twice as thick. */
export const coolWall = (op: string, s: number): number => (op === 'blow_molding' || op === 'thermoforming' ? 2 * s : s);

/** Time (s) until the heat has passed through the wall: t = 0.18 s²/α. */
export const wallTime = (op: string, s: number, alpha: number): number => (FO_COOL * coolWall(op, s) ** 2) / alpha;

/** Loading, closing, opening and ejecting, s. */
export const handling = (op: string): number => (op === 'compression_molding' ? 15 : 4);

export const wallTemp = (m: WallModel, xi: number, Fo: number) => m.Tw + (m.T0 - m.Tw) * plateTheta(xi, Fo);

/** Frozen (or cured) skin on each side as a fraction of the wall, 0..0.5. */
export function frozenSkin(m: WallModel, Fo: number): number {
  if (Fo <= 0) return 0;
  const solid = (xi: number) => (m.heating ? wallTemp(m, xi, Fo) >= m.Tsolid : wallTemp(m, xi, Fo) <= m.Tsolid);
  if (solid(0.5)) return 0.5;
  let lo = 0;
  let hi = 0.5;
  for (let i = 0; i < 18; i++) {
    const c = (lo + hi) / 2;
    if (solid(c)) lo = c;
    else hi = c;
  }
  return lo;
}

// ───────────────────────────── injection moulding ─────────────────────────────

export function injectionTimeline(tCool: number) {
  const coolShare = 0.45 * (tCool / (tCool + 4));
  return timeline([
    { name: 'inject', share: 0.3 },
    { name: 'pack', share: 0.1 },
    { name: 'cool', share: coolShare },
    { name: 'open', share: 0.08, ease: EASE.inOut },
    { name: 'eject', share: Math.max(0.02, 1 - 0.48 - coolShare), ease: EASE.inOut },
  ] as const);
}

/** Round tray in section: outer radius hc, wall w, depth d. Barrel bore R and screw stroke hold exactly one shot. */
export function traySize(aprojCm2: number, sWall: number) {
  const hc = clamp(28 + Math.sqrt(aprojCm2) * 1.7, 32, 66);
  const w = clamp(3 + sWall * 1.6, 3.8, 11);
  const d = 34;
  const vDisc = Math.PI * hc * hc * w;
  const vRim = 2 * Math.PI * (hc - w / 2) * w * (d - w);
  const V = vDisc + vRim;
  const R = clamp(Math.sqrt(V / (Math.PI * 64)), 15, 30);
  return { hc, w, d, V, vDisc, R, stroke: V / (Math.PI * R * R) };
}

/** Melt front for a filled volume: radius in the disc, then length along the rim. */
export function trayFill(t: ReturnType<typeof traySize>, u: number): { r: number; l: number } {
  const v = clamp(u, 0, 1) * t.V;
  if (v <= t.vDisc) return { r: Math.sqrt(v / (Math.PI * t.w)), l: 0 };
  return { r: t.hc, l: (v - t.vDisc) / (2 * Math.PI * (t.hc - t.w / 2) * t.w) };
}

// ───────────────────────────── extrusion blow moulding ─────────────────────────────

export const blowTimeline = timeline([
  { name: 'extrude', share: 0.25 },
  { name: 'close', share: 0.12, ease: EASE.inOut },
  { name: 'blow', share: 0.2, ease: EASE.inOut },
  { name: 'cool', share: 0.25 },
  { name: 'open', share: 0.18, ease: EASE.inOut },
] as const);

export const BLOW = { neckH: 24, shoulderH: 40, H: 176, corner: 12, closure: 30, Rp: 19 } as const;

/** Bottle cavity: outer profile from the neck (top) to the weld at the bottom. */
export function bottleProfile(Rb: number, wp: number, n = 72): Pt[] {
  const { neckH, shoulderH, H, corner, Rp } = BLOW;
  const Rn = Rp + 1.5;
  const key: Pt[] = [P(Rn, 0), P(Rn, neckH)];
  for (let i = 1; i <= 12; i++) key.push(P(lerp(Rn, Rb, EASE.inOut(i / 12)), neckH + (shoulderH * i) / 12));
  key.push(...arcPts(Rb - corner, H - corner, corner, 0, Math.PI / 2, 8), P(wp, H));
  const len = [0];
  for (let i = 1; i < key.length; i++) len.push(len[i - 1] + Math.hypot(key[i].x - key[i - 1].x, key[i].y - key[i - 1].y));
  const L = len[len.length - 1];
  return Array.from({ length: n + 1 }, (_, k) => {
    const s = (k / n) * L;
    let i = 1;
    while (i < key.length - 1 && len[i] < s) i++;
    const u = (s - len[i - 1]) / (len[i] - len[i - 1] || 1);
    return P(lerp(key[i - 1].x, key[i].x, u), lerp(key[i - 1].y, key[i].y, u));
  });
}

/** Pinched parison before inflation, point by point where the material of the bottle came from. */
function parisonProfile(target: readonly Pt[], half: number): Pt[] {
  const { H, closure, Rp } = BLOW;
  const y0 = H - closure;
  const i0 = target.findIndex((q) => q.y > y0);
  const rest = target.length - 1 - i0;
  return target.map((q, i) => {
    if (i < i0) return P(Rp, q.y);
    const u = (i - i0 + 1) / (rest + 1);
    // quarter ellipse from the cylinder to the pinch line
    return P(half + (Rp - half) * Math.cos((u * Math.PI) / 2), y0 + closure * Math.sin((u * Math.PI) / 2));
  });
}

/**
 * Parison between the closed halves, inflation u = 0..1. The wall moves outwards until it touches the cavity and
 * stays there; the local wall follows from the volume of each ring element.
 */
export function blowFrame(Rb: number, wp: number, u: number) {
  const target = bottleProfile(Rb, wp);
  const start = parisonProfile(target, wp);
  const D = target.map((q, i) => Math.hypot(q.x - start[i].x, q.y - start[i].y));
  const reach = clamp(u, 0, 1) * Math.max(...D);
  const outer = start.map((q, i) => {
    const v = D[i] < 1e-6 ? 1 : Math.min(1, reach / D[i]);
    return P(lerp(q.x, target[i].x, v), lerp(q.y, target[i].y, v));
  });
  const seg = (pts: readonly Pt[], i: number) => ({ ds: Math.max(0.05, Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y)), r: (pts[i].x + pts[i + 1].x) / 2 });
  const tSeg = outer.slice(1).map((_, i) => {
    const a = seg(start, i);
    const V = (a.r - Math.min(wp, a.r) / 2) * Math.min(wp, a.r) * a.ds; // per 2π
    const b = seg(outer, i);
    const q = b.r * b.r - (2 * V) / b.ds;
    return q > 0 ? b.r - Math.sqrt(q) : b.r;
  });
  const t = outer.map((_, i) => (i === 0 ? tSeg[0] : i === outer.length - 1 ? tSeg[i - 1] : (tSeg[i - 1] + tSeg[i]) / 2));
  const inner = outer.map((q, i) => {
    const a = outer[Math.max(0, i - 1)];
    const b = outer[Math.min(outer.length - 1, i + 1)];
    const L = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    // path runs downwards: the inside is on its right
    return P(Math.max(0, q.x - ((b.y - a.y) / L) * t[i]), q.y + ((b.x - a.x) / L) * t[i]);
  });
  return { outer, inner, t, contact: D.map((d) => d <= reach + 1e-6), target };
}

// ───────────────────────────── vacuum thermoforming ─────────────────────────────

export const thermoTimeline = timeline([
  { name: 'heat', share: 0.3 },
  { name: 'retract', share: 0.07, ease: EASE.inOut },
  { name: 'draw', share: 0.43, ease: EASE.inOut },
  { name: 'cool', share: 0.2 },
] as const);

/**
 * Half of a sheet (thickness t0) sucked into a long trough of half-width a and depth H, plane strain.
 * The free part is a circular arc of uniform thickness; material that touches the mould sticks and keeps its
 * thickness. q = 0: sag only, q = 1: corner radius rEnd. Coordinates: x from the centre, y downwards from the rim.
 */
export function drapeSheet(a: number, H: number, t0: number, q: number, rEnd: number, sag0: number) {
  const N = 300;
  let A = t0 * a;
  let t = t0;
  const floor: [Pt, number][] = [];
  const wall: [Pt, number][] = [];
  const shape = (v: number) => {
    if (v <= 0.4) {
      const s = Math.max(0.05, lerp(sag0, H, v / 0.4));
      const R = (a * a + s * s) / (2 * s);
      return { R, c: P(0, s - R), th0: 0, th1: Math.asin(clamp(a / R, -1, 1)), xc: 0, yw: 0 };
    }
    if (v <= 0.65) {
      const xc = ((a - H) * (v - 0.4)) / 0.25;
      const R = ((a - xc) ** 2 + H * H) / (2 * H);
      return { R, c: P(xc, H - R), th0: 0, th1: Math.atan2(a - xc, -(H - R)), xc, yw: 0 };
    }
    const r = lerp(H, rEnd, (v - 0.65) / 0.35);
    return { R: r, c: P(a - r, H - r), th0: 0, th1: Math.PI / 2, xc: a - r, yw: H - r };
  };
  let g = shape(0);
  const free = () => {
    const th = g.th1 - g.th0;
    const e = A / (g.R * th);
    t = e / g.R < 0.02 ? e * (1 + e / (2 * g.R)) : g.R - Math.sqrt(Math.max(0, g.R * g.R - (2 * A) / th));
  };
  free();
  for (let i = 1; i <= N; i++) {
    const v = (clamp(q, 0, 1) * i) / N;
    const n = shape(v);
    const dF = n.xc - g.xc;
    const dW = n.yw - g.yw;
    if (dF > 0) {
      if (floor.length === 0) floor.push([P(0, H), t]);
      floor.push([P(n.xc, H), t]);
    }
    if (dW > 0) {
      if (wall.length === 0) wall.push([P(a, 0), t]);
      wall.push([P(a, n.yw), t]);
    }
    A -= t * (Math.max(0, dF) + Math.max(0, dW));
    g = n;
    free();
  }
  const arc: [Pt, number][] = Array.from({ length: 33 }, (_, i) => {
    const th = lerp(g.th0, g.th1, i / 32);
    return [P(g.c.x + g.R * Math.sin(th), g.c.y + g.R * Math.cos(th)), t];
  });
  const all = [...floor, ...arc, ...[...wall].reverse()].filter(([p], i, l) => i === 0 || Math.hypot(p.x - l[i - 1][0].x, p.y - l[i - 1][0].y) > 0.02);
  const lower = all.map(([p]) => p);
  const th = all.map(([, v]) => v);
  const upper = lower.map((p, i) => {
    const a0 = lower[Math.max(0, i - 1)];
    const b0 = lower[Math.min(lower.length - 1, i + 1)];
    const L = Math.hypot(b0.x - a0.x, b0.y - a0.y) || 1;
    return P(i === 0 ? 0 : p.x + ((b0.y - a0.y) / L) * th[i], p.y - ((b0.x - a0.x) / L) * th[i]);
  });
  // the clamped rim keeps the full thickness
  return { lower, upper, t: th, tFree: t, touching: g.xc > 0 || g.yw > 0 };
}

export function thermoFrame(a: number, t0Px: number, progress: number) {
  const H = Math.min(82, a);
  const draw = thermoTimeline.e(progress, 'draw');
  const heat = thermoTimeline.u(progress, 'heat');
  const cool = thermoTimeline.u(progress, 'cool');
  const sag = 7 * heat;
  const s = drapeSheet(a, H, t0Px, draw, 10, sag);
  return {
    phase: thermoTimeline.at(progress).name,
    H,
    ...s,
    heaterOff: thermoTimeline.e(progress, 'retract'),
    /** 0 = room temperature, 1 = forming temperature. */
    heat: draw > 0 ? 1 - cool : heat,
    vacuum: draw > 0 && cool < 1,
    thicknessPx: s.tFree,
    draw,
    cool,
  };
}

// ───────────────────────────── blown film ─────────────────────────────

/** Steady bubble between the die (z = 0) and the nip (z = Z), frost line at zf. r·v·t is constant. */
export function filmBubble(Rd: number, BUR: number, DDR: number, Z: number, zf: number) {
  const S = (z: number) => EASE.inOut(clamp(z / zf, 0, 1));
  const r = (z: number) => Rd * (1 + (BUR - 1) * EASE.inOut(clamp((z / zf - 0.12) / 0.88, 0, 1)));
  const v = (z: number) => Math.pow(DDR, S(z));
  const t = (z: number) => Rd / (r(z) * v(z));
  const n = 400;
  const time = [0];
  for (let i = 1; i <= n; i++) time.push(time[i - 1] + (Z / n) * (0.5 / v((Z * (i - 1)) / n) + 0.5 / v((Z * i) / n)));
  const T = time[n];
  const at = (tau: number) => {
    if (tau <= 0) return 0;
    let i = 1;
    while (i < n && time[i] < tau) i++;
    return (Z / n) * (i - 1 + clamp((tau - time[i - 1]) / (time[i] - time[i - 1]), 0, 1));
  };
  return { r, v, t, T, at };
}

// ───────────────────────────── compression moulding ─────────────────────────────

export const compTimeline = timeline([
  { name: 'load', share: 0.14 },
  { name: 'compress', share: 0.34, ease: EASE.out2 },
  { name: 'cure', share: 0.3 },
  { name: 'open', share: 0.12, ease: EASE.inOut },
  { name: 'eject', share: 0.1, ease: EASE.inOut },
] as const);

/** Dish of revolution: cavity radius Rc, base gb, rim height hr above the base; the charge has 3 % excess. */
export function compGeometry(sWall: number) {
  const gb = clamp(6 + sWall * 1.6, 7, 18);
  const Rc = 108;
  const Rb = Rc - gb * 1.15;
  const hr = 30;
  const ring = Rc * Rc - Rb * Rb;
  const vPart = Rc * Rc * gb + ring * hr; // per π
  return { gb, Rc, Rb, hr, ring, vPart, V: vPart * 1.03, r0: Rb * 0.64 };
}

/** Charge between the cavity floor and the punch at gap g (volumes per π). */
export function compCharge(c: ReturnType<typeof compGeometry>, g: number) {
  const { Rc, Rb, ring, hr, gb, V } = c;
  const r = Math.min(Rc, Math.sqrt(V / g));
  if (r < Rc) return { r, rim: g, flash: 0, tFlash: 0, full: 0 };
  const room = g + hr;
  const z = (V - Rb * Rb * g) / ring;
  if (z <= room) return { r, rim: z, flash: 0, tFlash: 0, full: z / room };
  const vf = V - (Rb * Rb * g + ring * room);
  const tFlash = Math.max(1.4, g - gb);
  return { r, rim: room, flash: Math.sqrt(Rc * Rc + vf / tFlash) - Rc, tFlash, full: 1 };
}

export function compFrame(progress: number, sWall = 2.5) {
  const c = compGeometry(sWall);
  const h0 = c.V / (c.r0 * c.r0);
  const load = compTimeline.u(progress, 'load');
  const close = compTimeline.e(progress, 'compress');
  const open = compTimeline.e(progress, 'open');
  const gStart = h0 + 100;
  const g = lerp(gStart, c.gb, close);
  // the punch touches the charge at g = h0
  const s = compCharge(c, Math.min(g, h0));
  return {
    phase: compTimeline.at(progress).name,
    geo: c,
    h0,
    load,
    /** Punch face above the cavity floor. */
    punch: g + open * 78,
    gap: g,
    charge: s,
    hPart: Math.min(g, h0),
    halfW: s.r,
    touching: g <= h0,
    cure: compTimeline.u(progress, 'cure'),
    cured: compTimeline.u(progress, 'cure') >= 1,
    eject: compTimeline.e(progress, 'eject'),
  };
}
