/**
 * Pure geometry + kinematics of the machining animations (no React).
 * Material is removed only where the tool has been; tools are rigid; rotation and feed are linked
 * through the feed per revolution (shown slowed down by a constant factor).
 */
import type { Pt } from '../../core/geometry2d';
import { spinDeg } from '../../core/kinematics';
import { DEG, clamp, lerp } from '../../core/numeric';
import { isMilling, type CutPass, type MachParams, type MachSolution, type PassPlan } from './model';

/** Revolutions during the pass and the slowed-down number drawn. */
export function revolutions(p: MachParams, sol: MachSolution): { real: number; vis: number } {
  if (p.mode === 'broaching') return { real: 0, vis: 0 };
  if (p.mode === 'passes') {
    const real = (p.plan as PassPlan).passes.reduce((s, q) => s + p.Lcut / q.f, 0);
    return { real, vis: clamp(real / 25, 6, 60) };
  }
  const travel = p.mode === 'facing' ? p.D / 2 : p.mode === 'grooving' ? p.d : p.Lcut + sol.approach * (p.mode === 'face_milling' || p.mode === 'end_milling' ? 2 : 1);
  const perRev = isMilling(p.mode) ? p.f * p.zTeeth : p.mode === 'threading' ? p.threadPitch : p.f;
  const real = travel / Math.max(1e-9, perRev);
  return { real, vis: clamp(real / 25, 2, 30) };
}

/** Lines painted along a rotating cylinder (side view): y offsets of the visible ones. */
export function rotatingStripes(turns: number, count = 4): number[] {
  const out: number[] = [];
  for (let k = 0; k < count; k++) {
    const ph = 2 * Math.PI * (turns + k / count);
    if (Math.sin(ph) > 0.05) out.push(-Math.cos(ph));
  }
  return out;
}

// ───────────────────────────── scale of the lathe drawings ─────────────────────────────

/** Axis height and chuck face of the plan views. */
export const LATHE = { cy: 116, xFace: 84 };

/** Uniform scale from the diameter; the length is only shortened when the bar would be too thin to read. */
export function latheScale(D: number, L: number, maxR = 58, maxLen = 330, minR = 24) {
  const R = Math.max(minR, Math.min(maxR / (D / 2), maxLen / Math.max(L, 1e-9)) * (D / 2));
  const k = R / (D / 2);
  const len = clamp(k * L, 50, maxLen);
  return { k, R, len, lengthToScale: Math.abs(len / (k * L) - 1) < 0.02 };
}

/** Depth of cut in px: to scale unless it would be thinner than `min`. */
const radialPx = (k: number, d: number, min: number, max: number) => clamp(k * d, min, Math.max(min, max));

/** Straight turning (and the economics study): the tool leaves the machined diameter behind it. */
export function turnFrame(p: MachParams, progress: number, opts: { maxR?: number; maxLen?: number; xFace?: number } = {}) {
  const sc = latheScale(p.D, p.Lcut, opts.maxR, opts.maxLen);
  const xFace = opts.xFace ?? LATHE.xFace;
  const dPx = radialPx(sc.k, p.d, 2.5, sc.R - 3);
  const xEnd = xFace + 36;
  const xStart = xEnd + sc.len;
  return { ...sc, xFace, R0: sc.R, Rf: sc.R - dPx, dPx, depthToScale: dPx < sc.k * p.d * 1.02, xStart, xEnd, xTool: lerp(xStart, xEnd, clamp(progress, 0, 1)) };
}

/** At most this many passes of a pass plan are drawn; a longer plan shows evenly chosen ones. */
export const SHOWN_PASSES = 12;

/** Index of the drawn passes: all of them, or the first, the last of each group and evenly spaced ones between. */
export function shownPasses(plan: PassPlan): number[] {
  const n = plan.passes.length;
  if (n <= SHOWN_PASSES) return plan.passes.map((_, i) => i);
  const lastRough = plan.groups[0].kind === 'rough' ? plan.groups[0].n - 1 : -1;
  const set = new Set([0, n - 1, ...(lastRough >= 0 ? [lastRough] : []), ...(lastRough >= 0 && lastRough + 1 < n ? [lastRough + 1] : [])]);
  for (let i = 1; set.size < SHOWN_PASSES && i < SHOWN_PASSES; i++) set.add(Math.round((i * (n - 1)) / SHOWN_PASSES));
  return [...set].sort((a, b) => a - b);
}

export interface PassFrame {
  k: number;
  R: number;
  len: number;
  lengthToScale: boolean;
  xFace: number;
  /** Left end of the cut (shoulder) and free end of the bar. */
  xEnd: number;
  xStart: number;
  xTool: number;
  /** Tip radius of the tool; larger than rNow while it returns. */
  rTool: number;
  /** Radius ahead of the tool (before this pass) and behind it. */
  rAhead: number;
  rNow: number;
  cutting: boolean;
  /** Pass number from 0 in the plan, drawn pass numbers, share of the pass that is done. */
  index: number;
  shown: number[];
  u: number;
  pass: CutPass;
  stages: [string, number][];
}

/**
 * Roughing and finishing passes, drawn to scale. Every pass takes its share of the real cutting time; between two passes the
 * tool clears the work and returns quickly (this time is not counted).
 */
export function passFrame(p: MachParams, progress: number): PassFrame {
  const plan = p.plan as PassPlan;
  const sc = latheScale(p.D, p.Lcut, 58, 320);
  const shown = shownPasses(plan);
  const mean = shown.reduce((s, i) => s + plan.passes[i].t, 0) / shown.length;
  const w = shown.map((i) => plan.passes[i].t / mean);
  const back = 0.34;
  const total = w.reduce((a, b) => a + b, 0) + back * (shown.length - 1);
  const xEnd = LATHE.xFace + 36;
  const xStart = xEnd + sc.len;
  let t = clamp(progress, 0, 1) * total;
  let j = 0;
  while (j < shown.length - 1 && t > w[j] + back) { t -= w[j] + back; j++; }
  const cutting = t <= w[j] + 1e-9;
  const u = cutting ? clamp(t / w[j], 0, 1) : 1;
  const r = (i: number) => (sc.k * plan.passes[i].D1) / 2;
  const rNow = r(shown[j]);
  const rAhead = j === 0 ? sc.R : r(shown[j - 1]);
  const b = cutting ? 0 : (t - w[j]) / back;
  const lift = cutting ? 0 : b < 0.2 ? b / 0.2 : b < 0.8 ? 1 : (1 - b) / 0.2;
  const clear = sc.R + 7;
  // after the return the tool is set to the radius of the next pass
  const rSet = !cutting && b >= 0.8 ? r(shown[Math.min(j + 1, shown.length - 1)]) : rNow;
  const along = cutting ? u : 1 - clamp((b - 0.2) / 0.6, 0, 1);
  // the tool waits just outside the free end while it is set to the next depth
  const xOut = xStart + 3 * (cutting ? 0 : clamp((b - 0.2) / 0.6, 0, 1));
  let at = 0;
  const ends = w.map((x, i) => { at += x + (i < w.length - 1 ? back : 0); return at / total; });
  const nR = plan.groups[0].kind === 'rough' ? plan.groups[0].n : 0;
  const lastRough = shown.filter((i) => i < nR).length - 1;
  const stages: [string, number][] = [];
  if (lastRough >= 0) stages.push([`Roughing, ${nR} ${nR > 1 ? 'passes' : 'pass'}`, lastRough === shown.length - 1 ? 1 : ends[lastRough]]);
  if (lastRough < shown.length - 1) { const nF = plan.passes.length - nR; stages.push([`Finishing, ${nF} ${nF > 1 ? 'passes' : 'pass'}`, 1]); }
  return {
    ...sc,
    xFace: LATHE.xFace,
    xEnd,
    xStart,
    xTool: lerp(xOut, xEnd, along),
    rTool: lerp(rSet, clear, lift),
    rAhead,
    rNow,
    cutting,
    index: shown[j],
    shown,
    u,
    pass: plan.passes[shown[j]],
    stages,
  };
}

/** Real cutting time (min) up to the current state of the animation, returns not counted. */
export const passTime = (plan: PassPlan, f: PassFrame) => plan.passes.slice(0, f.index).reduce((s, q) => s + q.t, 0) + f.u * f.pass.t;

/** Facing: the tool feeds from the outer diameter to the axis; a disc of radius r and thickness d is still uncut. */
export function faceFrame(p: MachParams, progress: number) {
  const R0 = 58;
  const k = R0 / (p.D / 2);
  const dPx = radialPx(k, p.d, 3, 44);
  return { k, R0, dPx, depthToScale: Math.abs(dPx / (k * p.d) - 1) < 0.02, xFace: LATHE.xFace, xCut: 296, r: R0 * (1 - clamp(progress, 0, 1)) };
}

/** Boring: the bar enters from the free end; behind the tip the bore has the final radius. */
export function boreFrame(p: MachParams, progress: number) {
  const R1 = p.D / 2 + p.d;
  const k0 = Math.min(60 / R1, 296 / p.Lcut);
  const r1 = Math.max(26, k0 * R1);
  const k = r1 / R1;
  const dPx = radialPx(k, p.d, 2.5, r1 * 0.6);
  const r0 = r1 - dPx;
  const len = clamp(k * p.Lcut, 60, 296);
  const xEnd = LATHE.xFace + 26;
  const xStart = xEnd + len;
  return { k, r0, r1, dPx, depthToScale: dPx < k * p.d * 1.02, lengthToScale: Math.abs(len / (k * p.Lcut) - 1) < 0.02, Rout: r1 + Math.max(18, r1 * 0.34), barR: r0 * 0.52, xEnd, xStart, len, xTool: lerp(xStart, xEnd, clamp(progress, 0, 1)) };
}

// ───────────────────────────── peripheral (slab) milling ─────────────────────────────

export interface MillFrame {
  /** px per mm. */
  k: number;
  x0: number;
  x1: number;
  xC: number;
  yC: number;
  r: number;
  /** Approach: half the contact chord. */
  A: number;
  /** Engagement angle of one tooth (rad). */
  psi: number;
  /** Top surface of the stock. */
  surface: Pt[];
  /** Rotation of the cutter (SVG degrees). */
  angle: number;
  exit: Pt;
  ySurfCut: number;
  ySurfUncut: number;
  schematic: boolean;
}

/** The stock is at rest in these coordinates; the view moves the table so that the arbor keeps its place. */
export function millFrame(p: MachParams, revsVis: number, progress: number): MillFrame {
  const r = Math.max(28, Math.min(60 / (p.D / 2), 320 / p.Lcut) * (p.D / 2));
  const k = r / (p.D / 2);
  const len = clamp(k * p.Lcut, 60, 320);
  const dPx = clamp(k * p.d, 3, 0.75 * r);
  const ySurfCut = 152;
  const ySurfUncut = ySurfCut - dPx;
  const yC = ySurfCut - r;
  const A = Math.sqrt(Math.max(0, r * r - (r - dPx) ** 2));
  const x0 = 95;
  const x1 = x0 + len;
  const xC = lerp(x0 - A, x1, progress);
  const surface: Pt[] = [];
  const n = 160;
  for (let i = 0; i <= n; i++) {
    const x = lerp(x0, x1, i / n);
    let y = ySurfUncut;
    if (x <= xC) y = ySurfCut;
    else if (x < xC + A - 1e-9) y = Math.max(ySurfUncut, yC + Math.sqrt(Math.max(0, r * r - (x - xC) ** 2)));
    surface.push({ x, y });
  }
  // up (conventional) milling: at the bottom the teeth move with the feed direction of the cutter (+x)
  // relative to the work ⇒ counter-clockwise; climb (down) milling turns the other way
  const surfTravel = revsVis * 2 * Math.PI * r * progress;
  return {
    k,
    x0,
    x1,
    xC,
    yC,
    r,
    A,
    psi: Math.acos(clamp(1 - dPx / r, -1, 1)),
    surface,
    angle: spinDeg(surfTravel, r, { x: 0, y: r }, { x: p.climb ? -1 : 1, y: 0 }),
    exit: { x: xC + A, y: ySurfUncut },
    ySurfCut,
    ySurfUncut,
    schematic: Math.abs(len / (k * p.Lcut) - 1) > 0.02 || Math.abs(dPx / (k * p.d) - 1) > 0.02,
  };
}

/** Uncut chip thickness of a tooth of a peripheral cutter at the angle θ from the finished surface: t = f·sin θ. */
export const millChip = (f: number, theta: number, psi: number) => (theta >= 0 && theta <= psi ? f * Math.sin(theta) : 0);

/** The same for a face mill on the centre line of the cut: t = f·cos θ, θ from the feed direction, |θ| ≤ ψ/2 with sin(ψ/2) = w/D. */
export const faceChip = (f: number, theta: number, half: number) => (Math.abs(theta) <= half ? f * Math.cos(theta) : 0);

/**
 * Sum of the chip thicknesses of all teeth in the cut over the rotation angle, and its mean. With a constant specific
 * energy the cutting force follows this sum, so F(θ) = F_c·sum/mean has the average F_c = P/V.
 * `inWork` tells whether a tooth meets the work at q, its distance ahead of the cutter axis in radii (entry and exit).
 */
export function toothLoad(p: MachParams, rot: number, inWork: (q: number) => boolean = () => true): { sum: number; mean: number; engaged: number } {
  const n = p.zTeeth;
  const step = (2 * Math.PI) / n;
  const face = p.mode === 'face_milling';
  // an end mill meets the radial depth w the way a slab mill meets the depth d
  const psi = Math.acos(clamp(1 - (2 * (p.mode === 'end_milling' ? p.wMill : p.d)) / p.D, -1, 1));
  const half = Math.asin(clamp(p.wMill / p.D, 0, 1));
  let sum = 0;
  let engaged = 0;
  for (let i = 0; i < n; i++) {
    let th = (rot + i * step) % (2 * Math.PI);
    if (th < 0) th += 2 * Math.PI;
    if (face && th > Math.PI) th -= 2 * Math.PI;
    // up milling: θ from the finished surface (chip starts thin); climb milling meets the thick end first
    if (!face && p.climb && th <= psi) th = psi - th;
    const h = !inWork(face ? Math.cos(th) : Math.sin(th)) ? 0 : face ? faceChip(p.f, th, half) : millChip(p.f, th, psi);
    if (h > 0) engaged++;
    sum += h;
  }
  const mean = face ? (n * p.f * 2 * Math.sin(half)) / (2 * Math.PI) : (n * p.f * (1 - Math.cos(psi))) / (2 * Math.PI);
  return { sum, mean, engaged };
}

// ───────────────────────────── end milling ─────────────────────────────

export interface EndMillFrame {
  k: number;
  /** Cutter radius and radial depth of cut (px). */
  r: number;
  w: number;
  /** Ends of the part, cutter centre and overtravel at both ends (px). */
  x0: number;
  x1: number;
  xC: number;
  A: number;
  /** Engagement angle ψ, cos ψ = 1 − 2w/D. */
  psi: number;
  /**
   * Front of the uncut layer, (x, distance from the finished wall towards the uncut edge, 0..w): everything the cutter has passed
   * is gone. At a given distance the circle reaches furthest at x = xC + √(r² − (r − s)²).
   */
  front: Pt[];
  /** Rotation of the cutter (rad), clockwise seen from above. */
  turn: number;
  lengthToScale: boolean;
}

/** Plan view of an end mill that cuts a strip of width w off the side of the part. */
export function endMillFrame(p: MachParams, revsVis: number, progress: number): EndMillFrame {
  const r = Math.max(22, Math.min(46 / (p.D / 2), 330 / p.Lcut) * (p.D / 2));
  const k = r / (p.D / 2);
  const len = clamp(k * p.Lcut, 60, 340);
  const w = Math.min(2 * r, Math.max(2, k * p.wMill));
  const A = w >= r ? r : Math.sqrt(Math.max(0, 2 * r * w - w * w));
  const x0 = 95;
  const x1 = x0 + len;
  const xC = lerp(x0 - A, x1 + A, clamp(progress, 0, 1));
  const front = Array.from({ length: 49 }, (_, i) => {
    const s = (w * i) / 48;
    return { x: clamp(xC + Math.sqrt(Math.max(0, r * r - (r - s) ** 2)), x0, x1), y: s };
  });
  return { k, r, w, x0, x1, xC, A, psi: Math.acos(clamp(1 - w / r, -1, 1)), front, turn: 2 * Math.PI * revsVis * clamp(progress, 0, 1), lengthToScale: Math.abs(len / (k * p.Lcut) - 1) < 0.02 };
}

// ───────────────────────────── broaching ─────────────────────────────

export interface BroachFrame {
  xB: number;
  len: number;
  spacing: number;
  nVis: number;
  rise: number;
  /** Tooth tips (x, depth below the original surface); index 0 = leading tooth. */
  teeth: { x: number; depth: number }[];
  surface: Pt[];
  xPartL: number;
  xPartR: number;
  ySurf: number;
  /** Vertical magnification of the rise per tooth. */
  riseScale: number;
  schematic: boolean;
}

export function broachFrame(p: MachParams, sol: MachSolution, progress: number): BroachFrame {
  const nVis = clamp(Math.round(sol.teeth) || 4, 4, 12);
  // stroke picture: broach left of the part at the start, right of it at the end
  const k0 = 700 / (2 * nVis * p.pitch + p.Lcut);
  const spacing = clamp(k0 * p.pitch, 13, 24);
  const partLen = clamp((spacing / p.pitch) * p.Lcut, 60, 700 - 2 * nVis * spacing);
  const maxStep = clamp(12 + p.d * 4, 14, 34);
  const rise = maxStep / nVis;
  const len = nVis * spacing + 16;
  const xPartL = 380 - partLen / 2;
  const xPartR = 380 + partLen / 2;
  const ySurf = 128;
  // the broach travels until its last tooth has left the part (teeth·pitch + L)
  const xB = lerp(xPartL - len - 5, xPartR + 5, progress);
  const teeth = Array.from({ length: nVis }, (_, i) => ({ x: xB + len - 8 - (i + 0.5) * spacing, depth: (i + 1) * rise }));
  const depthAt = (x: number) => teeth.reduce((dmax, t) => (t.x >= x ? Math.max(dmax, t.depth) : dmax), 0);
  // sharp steps at the tooth tips
  const xs = new Set<number>([xPartL, xPartR]);
  for (const t of teeth) if (t.x > xPartL && t.x < xPartR) xs.add(t.x).add(t.x + 1e-6);
  const surface = [...xs].sort((a, b) => a - b).map((x) => ({ x, y: ySurf + depthAt(x) }));
  const k = spacing / p.pitch;
  return { xB, len, spacing, nVis, rise, teeth, surface, xPartL, xPartR, ySurf, riseScale: rise / (k * p.f), schematic: nVis !== sol.teeth || Math.abs(partLen / (k * p.Lcut) - 1) > 0.02 };
}

/** Teeth in the cut after a broach travel s (mm): tooth i cuts while i·p ≤ s ≤ i·p + L. */
export function broachTeethInCut(p: MachParams, teeth: number, s: number): number {
  let n = 0;
  for (let i = 0; i < teeth; i++) if (s >= i * p.pitch && s < i * p.pitch + p.Lcut) n++;
  return n;
}

// ───────────────────────────── drilling ─────────────────────────────

export interface DrillFrame {
  cx: number;
  yTop: number;
  halfW: number;
  coneH: number;
  /** Depth of the drill point below the surface (the drill and spindle move down together); negative above the part. */
  shift: number;
  /** Final depth of the drill point (px) and the height it starts from. */
  travel: number;
  gap: number;
  /** Depth of the hole l (px). */
  len: number;
  schematic: boolean;
}

export function drillFrame(p: MachParams, progress: number): DrillFrame {
  const half = (clamp(p.point, 60, 180) / 2) * DEG;
  const A = (0.5 * p.D) / Math.tan(half);
  const k = Math.min(64 / p.D, 150 / (p.Lcut + A));
  const halfW = Math.max(8, 0.5 * p.D * k);
  const coneH = halfW / Math.tan(half + 1e-9);
  const lenPx = clamp(p.Lcut * k, 24, 150);
  // travel = starting height (when it is counted) + hole depth + point approach (when it is counted)
  const travel = lenPx + (p.drillPath === 'clearance' ? 0 : coneH);
  const gapMm = p.drillPath === 'point' ? 0 : p.hClear;
  const gap = Math.min(72, gapMm * (halfW / (0.5 * p.D)));
  return {
    cx: 138,
    yTop: 166,
    halfW,
    coneH,
    shift: progress * (gap + travel) - gap,
    travel,
    gap,
    len: lenPx,
    schematic: halfW > 0.5 * p.D * k + 0.5 || Math.abs(lenPx / (p.Lcut * k) - 1) > 0.02 || gap < gapMm * k * 0.98,
  };
}

/** Share of the steady torque while the point enters: the engaged radius grows linearly, MRR and torque with its square. */
export const drillEntry = (s: number, A: number) => (A > 0 ? Math.min(1, Math.max(0, s) / A) ** 2 : 1);

// ───────────────────────────── face milling ─────────────────────────────

export function faceMillFrame(p: MachParams, revsVis: number, progress: number) {
  const R = Math.max(26, Math.min(52 / (p.D / 2), 330 / (p.Lcut + p.D / 2)) * (p.D / 2));
  const k = R / (p.D / 2);
  const len = clamp(k * p.Lcut, 60, 360 - R);
  const dPx = clamp(k * p.d, 3, 40);
  const yCut = 154;
  const x0 = 95;
  const x1 = x0 + len;
  // path l + A + O with A = O = D/2: the cutter starts clear and ends past the part
  const xMill = lerp(x0 - R, x1 + R, progress);
  const half = Math.asin(clamp(p.wMill / p.D, 0, 1));
  // seen from above a right-hand cutter turns clockwise (SVG positive): θ from the feed direction
  return { k, R, dPx, yCut, yUncut: yCut - dPx, x0, x1, xMill, xCut: clamp(xMill + R, x0, x1), half, theta: 2 * Math.PI * revsVis * progress, schematic: Math.abs(len / (k * p.Lcut) - 1) > 0.02 || Math.abs(dPx / (k * p.d) - 1) > 0.02 };
}

// ───────────────────────────── lathe: taper, grooving, threading ─────────────────────────────

/** Taper turning: tool tip radius along the taper (large end at the chuck side, small end at the free end). */
export function taperFrame(p: MachParams, progress: number) {
  const sc = latheScale(p.D, p.Lcut);
  const halfR0 = sc.R;
  const halfR1 = halfR0 * (p.Dsmall / p.D);
  const xEnd = LATHE.xFace + 36; // end of the taper (towards the chuck)
  const xStart = xEnd + sc.len; // free end
  const rAt = (x: number) => (x >= xStart ? halfR1 : x <= xEnd ? halfR0 : lerp(halfR1, halfR0, (xStart - x) / sc.len));
  const xTool = lerp(xStart, xEnd, clamp(progress, 0, 1));
  return { ...sc, halfR0, halfR1, xStart, xEnd, xTool, rTool: rAt(xTool), rAt };
}

/** Grooving / cut-off: radial plunge, groove depth grows linearly with the radial feed. */
export function grooveFrame(p: MachParams, progress: number) {
  const halfR0 = 58;
  const k = halfR0 / (p.D / 2);
  const depthPx = Math.min(halfR0, k * p.d) * clamp(progress, 0, 1);
  const wPx = clamp(k * p.wMill, 4, 130);
  const cutOff = p.d >= p.D / 2 - 1e-9;
  const xG = 216;
  return { k, halfR0, depthPx, wPx, widthToScale: Math.abs(wPx / (k * p.wMill) - 1) < 0.02, xG, xBarR: xG + wPx + 62, cutOff, separated: cutOff && progress >= 1 - 1e-9 };
}

export const THREAD_PASSES = 3;

/**
 * Threading: several passes over the same length, one pitch per revolution. The infeed h·√(i/n) gives every pass the same
 * chip area. Between passes the tool retracts and returns while the spindle completes a whole number of turns, so that the
 * tool meets the same groove again (thread chasing).
 */
export function threadFrame(p: MachParams, progress: number) {
  const sc = latheScale(p.D, p.Lcut, 52, 262);
  const pitchPx = clamp(p.threadPitch * sc.k, 16, 44);
  const hPx = Math.min(0.6134 * pitchPx, sc.R * 0.42);
  const xEnd = LATHE.xFace + 58;
  const xStart = xEnd + sc.len;
  const shown = Math.min(THREAD_PASSES, p.passes);
  const back = 0.38; // return stroke in units of one cutting stroke
  const t = clamp(progress, 0, 1) * (shown + (shown - 1) * back);
  const i = Math.min(shown - 1, Math.floor(t / (1 + back) + 1e-12));
  const u = t - i * (1 + back);
  const cutting = u <= 1;
  const passNo = (j: number) => Math.round(((j + 1) * p.passes) / shown); // real pass number of a drawn pass
  const infeed = (j: number) => (j < 0 ? 0 : hPx * Math.sqrt(passNo(j) / p.passes));
  const cycle = Math.ceil(sc.len / pitchPx + 0.5); // whole turns per pass incl. the return
  const w = cutting ? 0 : (u - 1) / back;
  const s = cutting ? u : 1 - Math.min(1, Math.max(0, (w - 0.2) / 0.6)); // axial position, 1 = at the chuck end
  const lift = cutting ? 0 : w < 0.2 ? w / 0.2 : w < 0.8 ? 1 : (1 - w) / 0.2;
  const turns = i * cycle + (cutting ? (u * sc.len) / pitchPx : lerp(sc.len / pitchPx, cycle, w));
  return {
    ...sc,
    halfR0: sc.R,
    pitchPx,
    hPx,
    enlarged: pitchPx / (p.threadPitch * sc.k),
    xEnd,
    xStart,
    xTool: lerp(xStart, xEnd, s),
    rTool: sc.R - infeed(i) + lift * (infeed(i) + 8),
    /** Infeed of the groove ahead of and behind the tool. */
    hAhead: infeed(i - 1),
    hNow: infeed(i),
    cutting,
    pass: passNo(i),
    passesDrawn: Array.from({ length: shown }, (_, j) => passNo(j)),
    turns,
    /** Axial position of the groove roots on the silhouette next to the tool (mod pitch). */
    rootPhase: xStart - turns * pitchPx,
    stages: Array.from({ length: shown }, (_, j): [string, number] => [`Pass ${passNo(j)}`, Math.min(1, ((j + 1) * (1 + back)) / (shown + (shown - 1) * back))]),
  };
}
