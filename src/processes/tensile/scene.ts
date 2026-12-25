/**
 * Pure geometry + timelines of the material-test animations (no React).
 */
import type { Pt } from '../../core/geometry2d';
import { EASE, barrelProfile, timeline } from '../../core/kinematics';
import { clamp, lerp } from '../../core/numeric';

// ───────────────────────────── tension ─────────────────────────────

export const tensionTimeline = timeline([
  { name: 'load', share: 0.92 },
  { name: 'fracture', share: 0.08, ease: EASE.out2 },
] as const);

export interface TensionFrame {
  phase: 'load' | 'fracture';
  /** Current gage length (mm) and the strains. */
  l: number;
  eps: number;
  e: number;
  necking: boolean;
  /** Upper outline of the gage section (px, y measured from the axis, positive up). */
  profile: Pt[];
  k: number;
  xL: number;
  xR: number;
  r0: number;
  /** Gap opened at the fracture (px), 0 before. */
  gap: number;
  xNeck: number;
  schematic: boolean;
  /** Neck: depth and half-width of the cosine bump (px), 0 while the elongation is uniform. */
  delta: number;
  w: number;
}

/**
 * Uniform elongation (constant volume) until Considère (ε = n); afterwards only the neck thins
 * while the rest of the gage stays at the uniform diameter. Neck shape: cosine bump of half-width w,
 * depth Δ; w is fixed so that the neck reaches d_f exactly at l_f with the volume conserved.
 */
export function tensionFrame(l0: number, d0: number, lf: number, df: number, n: number, progress: number, fracture: boolean): TensionFrame {
  const pLoad = fracture ? tensionTimeline.u(progress, 'load') : progress;
  const l = lerp(l0, lf, pLoad);
  const eps = Math.log(l / l0);
  const k = Math.min(300 / Math.max(lf, l0), 40 / (d0 / 2), 8);
  const r0 = (d0 / 2) * k;
  const lu = Math.min(lf, l0 * Math.exp(Math.max(n, 0)));
  const ru = r0 * Math.sqrt(l0 / Math.max(l0, Math.min(l, lu)));
  const necking = l > lu + 1e-9;
  const rf = Math.min(ru, (df / 2) * k);
  const df0 = ru - rf;
  let delta = 0;
  let w = 0;
  let schematic = false;
  if (lf > lu + 1e-9 && df0 > 1e-9) {
    w = (ru * ru * (lf - lu) * k) / (2 * ru * df0 - 0.75 * df0 * df0);
    const wMax = (l * k) / 2;
    if (w > wMax) {
      w = wMax;
      schematic = true;
    }
    if (necking) {
      const c = (ru * ru * (l - lu) * k) / w;
      const disc = 4 * ru * ru - 3 * c;
      delta = disc >= 0 ? (2 * ru - Math.sqrt(disc)) / 1.5 : ru * 0.9;
      delta = Math.min(delta, ru * 0.95);
    }
  }
  const lenPx = l * k;
  const xL = 360 - lenPx / 2;
  const xR = 360 + lenPx / 2;
  const xNeck = 360;
  const profile: Pt[] = [];
  for (let i = 0; i <= 80; i++) {
    const x = lerp(xL, xR, i / 80);
    const s = w > 0 ? (x - xNeck) / w : 2;
    const b = Math.abs(s) < 1 ? 0.5 * (1 + Math.cos(Math.PI * s)) : 0;
    profile.push({ x, y: ru - delta * b });
  }
  const gap = fracture ? 14 * tensionTimeline.e(progress, 'fracture') : 0;
  return { phase: tensionTimeline.at(progress).name, l, eps, e: l / l0 - 1, necking, profile, k, xL, xR, r0, gap, xNeck, schematic, delta, w };
}

/**
 * Axial positions (px) of circumferential rings scribed at equal distances on the undeformed gage section.
 * Every slice between two rings keeps its volume, so the rings spread where the section thins.
 */
export function scribedRings(profile: readonly Pt[], n: number): number[] {
  const cum = [0];
  for (let i = 1; i < profile.length; i++) {
    const a = profile[i - 1];
    const b = profile[i];
    cum.push(cum[i - 1] + ((b.x - a.x) * (a.y * a.y + a.y * b.y + b.y * b.y)) / 3);
  }
  const total = cum[cum.length - 1];
  const out: number[] = [];
  for (let j = 1, i = 1; j < n; j++) {
    const v = (total * j) / n;
    while (i < cum.length - 1 && cum[i] < v) i++;
    const u = (v - cum[i - 1]) / Math.max(1e-12, cum[i] - cum[i - 1]);
    out.push(lerp(profile[i - 1].x, profile[i].x, u));
  }
  return out;
}

/** Smallest section of the drawn bar: radius, strain from the area, and radius of curvature of the neck surface (px). */
export function neckState(f: TensionFrame): { a: number; eps: number; R: number } {
  const a = Math.min(...f.profile.map((q) => q.y));
  return { a, eps: 2 * Math.log(f.r0 / a), R: f.delta > 1e-6 ? (2 * f.w * f.w) / (Math.PI * Math.PI * f.delta) : Infinity };
}

/** Axial stress over the neck section relative to the flow stress at its surface (Bridgman); 1 everywhere without a neck. */
export function neckStress(a: number, R: number, r: number): number {
  return Number.isFinite(R) ? 1 + Math.log((a * a + 2 * a * R - r * r) / (2 * a * R)) : 1;
}

/** Bar of the tension tests with its gripped ends, left gage mark at x0 (px, radii from the axis). */
export function barOutline(f: TensionFrame, x0: number) {
  const dx = x0 - f.xL;
  const xR = f.xR + dx;
  const rEnd = f.profile[0].y;
  const rg = f.r0 * 1.32 + 4;
  const N = 8;
  const filletL: Pt[] = Array.from({ length: N + 1 }, (_, i) => {
    const a = ((1 - i / N) * Math.PI) / 2;
    return { x: x0 - 2 - 22 * Math.sin(a), y: rEnd + (rg - rEnd) * (1 - Math.cos(a)) };
  });
  const top: Pt[] = f.profile.map((q) => ({ x: q.x + dx, y: q.y }));
  const filletR: Pt[] = filletL.map((q) => ({ x: x0 + xR - q.x, y: q.y })).reverse();
  /** Radius of the gage section at x. */
  const rAt = (x: number) => {
    const i = clamp(((x - x0) / (xR - x0)) * 80, 0, 79.999);
    const j = Math.floor(i);
    return lerp(top[j].y, top[j + 1].y, i - j);
  };
  const xN = f.xNeck + dx;
  const rN = rAt(xN);
  /** Width of the 45° shear lip of the cup-and-cone fracture. */
  const lip = Math.min(rN * 0.42, 11);
  return { dx, xR, xN, rEnd, rg, filletL, filletR, top, rAt, rN, lip };
}

/** Load to one reading, hold, then unload: the bar springs back by its elastic part. Lengths in mm; lPerm = l without a load. */
export const readingTimeline = timeline([
  { name: 'load', share: 0.62 },
  { name: 'hold', share: 0.08 },
  { name: 'unload', share: 0.3, ease: EASE.inOut },
] as const);

export function readingFrame(d: { l0: number; d0: number; l: number; lPerm: number }, progress: number) {
  const springs = d.lPerm < d.l;
  const phase = springs ? readingTimeline.at(progress).name : 'load';
  const up = springs ? readingTimeline.u(progress, 'load') : progress;
  const down = springs ? readingTimeline.e(progress, 'unload') : 0;
  const l = lerp(lerp(d.l0, d.l, up), d.lPerm, down);
  const f = tensionFrame(d.l0, d.d0, d.l, d.d0 * Math.sqrt(d.l0 / d.l), 99, (l - d.l0) / (d.l - d.l0), false);
  return { f, phase, up, down };
}

// ───────────────────────────── compression ─────────────────────────────

export const compressionTimeline = timeline([
  { name: 'approach', share: 0.08, ease: EASE.inOut },
  { name: 'compress', share: 0.92 },
] as const);

export function compressionFrame(h0: number, hf: number, d0: number, mu: number, progress: number) {
  const u = compressionTimeline.u(progress, 'compress');
  const h = lerp(h0, hf, u);
  const scale = clamp(120 / Math.max(h0, d0 * Math.sqrt(h0 / hf) * 1.2), 0.2, 6);
  const hPx = h * scale;
  const rHom = (d0 / 2) * Math.sqrt(h0 / h) * scale;
  const bulge = clamp(mu * 0.9 * (1 - h / h0) * rHom, 0, 0.3 * rHom);
  const prof = barrelProfile(rHom, bulge, 'axisym');
  return {
    phase: compressionTimeline.at(progress).name,
    h,
    hPx,
    scale,
    /** Initial radius in frame px. */
    r0: (d0 / 2) * scale,
    rEnd: prof.rEnd,
    ctrl: prof.ctrl,
    approachGap: 18 * (1 - compressionTimeline.e(progress, 'approach')),
    inContact: compressionTimeline.at(progress).name === 'compress' && u > 0,
    eps: Math.log(h0 / h),
  };
}

/** Radius of the barrelled specimen at the relative height v (0 = lower platen, 1 = upper platen); units of the frame. */
export const barrelRadius = (rEnd: number, ctrl: number, v: number): number => rEnd + 2 * (ctrl - rEnd) * v * (1 - v);

/**
 * Heights (relative, 0..1) of the n − 1 planes that divide the undeformed cylinder into equal slices: each slice keeps
 * its volume, so the slices next to the platens stay thicker than those in the barrel.
 */
export function compressionPlanes(rEnd: number, ctrl: number, n: number): number[] {
  const N = 120;
  const prof = Array.from({ length: N + 1 }, (_, i) => ({ x: i / N, y: barrelRadius(rEnd, ctrl, i / N) }));
  return scribedRings(prof, n);
}

// ───────────────────────────── torsion ─────────────────────────────

/** Torque raised to the elastic reading, then twisted to fracture. Without a fracture reading only the elastic part runs. */
export const torsionTimeline = timeline([
  { name: 'elastic', share: 0.3 },
  { name: 'plastic', share: 0.64 },
  { name: 'fracture', share: 0.06, ease: EASE.out2 },
] as const);

export function torsionFrame(r: number, l: number, phiDeg: number, turnsF: number, progress: number) {
  const k = Math.min(380 / l, 44 / r, 8);
  const halfR = r * k;
  const barL = l * k;
  const fracture = turnsF > 0;
  // twist to fracture when given, otherwise the measured elastic twist (exaggerated to be visible)
  const phiEl = (phiDeg * Math.PI) / 180;
  const phiEnd = fracture ? Math.max(turnsF * 2 * Math.PI, phiEl) : phiEl;
  const exaggerate = fracture ? 1 : Math.max(1, (0.6 * Math.PI) / Math.max(1e-9, phiEnd));
  /** Fraction of the elastic torque reading. */
  const torque = fracture ? torsionTimeline.u(progress, 'elastic') : progress;
  const phiTrue = fracture ? phiEl * torque + (phiEnd - phiEl) * torsionTimeline.u(progress, 'plastic') : phiEl * progress;
  const open = fracture ? torsionTimeline.e(progress, 'fracture') : 0;
  return { k, halfR, barL, phi: phiTrue * exaggerate, phiTrue, exaggerate, torque, plastic: fracture && progress > 0.3, broken: open > 0, gap: 12 * open, gamma: (r * phiTrue) / l };
}

// ───────────────────────────── hardness ─────────────────────────────

export const hardnessTimeline = timeline([
  { name: 'approach', share: 0.15, ease: EASE.inOut },
  { name: 'load', share: 0.4 },
  { name: 'dwell', share: 0.25 },
  { name: 'unload', share: 0.2, ease: EASE.inOut },
] as const);

export function hardnessFrame(D: number, d: number, progress: number) {
  const rBall = clamp(16 + D * 2.4, 20, 46);
  const aMax = rBall * (d / D); // indentation radius at full load
  const depthMax = rBall - Math.sqrt(Math.max(0, rBall * rBall - aMax * aMax));
  const at = hardnessTimeline.at(progress);
  const load = hardnessTimeline.u(progress, 'load');
  const unload = hardnessTimeline.e(progress, 'unload');
  // elastic recovery: the permanent indent keeps its diameter, its depth recovers a little
  const depthPerm = depthMax * (1 - 0.1 * unload);
  const depth = at.name === 'approach' || at.name === 'load' ? depthMax * load : depthPerm;
  const ballBottom = at.name === 'approach' ? -30 * (1 - at.e) : at.name === 'unload' ? depth - 60 * unload : depth;
  // after unloading the diameter is kept, the bottom springs back: a slightly larger radius of curvature than the ball
  const a = at.name === 'unload' || at.name === 'dwell' ? aMax : Math.sqrt(Math.max(0, 2 * rBall * depth - depth * depth));
  const R = depth > 1e-9 ? (a * a + depth * depth) / (2 * depth) : Infinity;
  /** Test force as a fraction of the full load: P = HB·πD·h, proportional to the depth. */
  const force = at.name === 'approach' ? 0 : at.name === 'load' ? load : at.name === 'dwell' ? 1 : 1 - clamp(unload / 0.12, 0, 1);
  return { phase: at.name, rBall, depth, a, R, force, ballBottom, inContact: at.name === 'load' || at.name === 'dwell' };
}

/** Surface of the Brinell block: depth (positive down) at the distance s from the axis, with a small pile-up; sizes × S. */
export function brinellSurface(f: ReturnType<typeof hardnessFrame>, S: number) {
  const a = f.a * S;
  const dep = f.depth * S;
  const Ri = f.depth > 0.01 ? f.R * S : 1e6;
  const aSafe = Math.max(a, 1);
  const pile = dep * 0.14;
  return (s: number): number => {
    if (s < a) return dep - (Ri - Math.sqrt(Math.max(0, Ri * Ri - s * s)));
    const t = (s - a) / (0.75 * aSafe);
    return t < 1 ? -pile * Math.sin(Math.PI * Math.min(1, t * 1.0 + 0.0)) * (1 - t * 0.4) : 0;
  };
}

export const VICKERS_HALF = (68 * Math.PI) / 180;

/**
 * Vickers pyramid with indentation diagonal d (any unit). HV does not depend on the load (geometric similarity), so the
 * depth grows with √P. Returned in units of d: depth h and half-width of the section through opposite faces.
 */
export function vickersFrame(d: number, progress: number) {
  const hMax = d / (2 * Math.SQRT2 * Math.tan(VICKERS_HALF));
  const at = hardnessTimeline.at(progress);
  const unload = hardnessTimeline.e(progress, 'unload');
  const force = at.name === 'approach' ? 0 : at.name === 'load' ? hardnessTimeline.u(progress, 'load') : at.name === 'dwell' ? 1 : 1 - clamp(unload / 0.12, 0, 1);
  const load = at.name === 'approach' ? 0 : at.name === 'load' ? Math.sqrt(force) : 1;
  const depth = hMax * load * (1 - 0.08 * unload);
  const half = (d / (2 * Math.SQRT2)) * load;
  const tip = at.name === 'approach' ? -0.9 * hMax * (1 - at.e) : at.name === 'unload' ? depth - 3.2 * hMax * unload : depth;
  return { phase: at.name, hMax, depth, half, diag: 2 * half * Math.SQRT2, tip, force };
}

export const rockwellTimeline = timeline([
  { name: 'approach', share: 0.15, ease: EASE.inOut },
  { name: 'minor', share: 0.15 },
  { name: 'major', share: 0.3 },
  { name: 'dwell', share: 0.15 },
  { name: 'reading', share: 0.25, ease: EASE.out2 },
] as const);

/** Rockwell C: the reading is the depth left by the major load, taken with the minor load still applied. Depths in mm. */
export function rockwellFrame(hrc: number, progress: number) {
  const dh = (100 - hrc) * 0.002;
  const h0 = 0.18 * dh + 0.006; // depth under the minor load (qualitative)
  const spring = 0.22 * dh; // elastic recovery when the major load is removed (qualitative)
  const at = rockwellTimeline.at(progress);
  const minor = rockwellTimeline.u(progress, 'minor');
  const major = rockwellTimeline.u(progress, 'major');
  const back = rockwellTimeline.e(progress, 'reading');
  const depth = at.name === 'approach' ? -0.05 * (1 - at.e) : h0 * minor + (dh + spring) * major - spring * back;
  const force = at.name === 'approach' ? 0 : 10 * minor + 140 * major - 140 * clamp(back / 0.5, 0, 1);
  return { phase: at.name, dh, h0, spring, depth, force };
}

/** Rockwell C diamond: 120° cone with a round tip of radius rt; half-width at the height z above the tip. */
export function rockwellCone(rt: number) {
  const tan60 = Math.tan((60 * Math.PI) / 180);
  // sphere up to the tangent point of the cone (30° from the axis normal)
  const zT = rt * (1 - Math.cos((30 * Math.PI) / 180));
  const xT = rt * Math.sin((30 * Math.PI) / 180);
  return {
    zT,
    half: (z: number): number => (z <= zT ? Math.sqrt(Math.max(0, 2 * rt * z - z * z)) : xT + (z - zT) * tan60),
    height: (x: number): number => (x <= xT ? rt - Math.sqrt(Math.max(0, rt * rt - x * x)) : zT + (x - xT) / tan60),
  };
}

// ───────────────────────────── fatigue ─────────────────────────────

/** Hourglass specimen of the drawn rotating-beam machine (px): radius at the distance s from the smallest section. */
export const HOURGLASS = { rMin: 15, rEnd: 23, half: 92 };
export function hourglassRadius(s: number): number {
  const { rMin, rEnd, half } = HOURGLASS;
  const Rc = (half * half + (rEnd - rMin) ** 2) / (2 * (rEnd - rMin));
  return Math.abs(s) >= half ? rEnd : rMin + Rc - Math.sqrt(Rc * Rc - s ** 2);
}

/** Fracture stage of the rotating-beam test. */
export const FATIGUE_END = 0.95;
export const FATIGUE_TURNS = 12;

/**
 * Rotating-beam test: cycles advance on the logarithmic scale of the S–N diagram from 10^x0 to 10^x1.
 * `crack` = crack depth / diameter (qualitative: it starts late and accelerates), 0 for a run-out.
 */
export function fatigueFrame(x0: number, x1: number, finite: boolean, progress: number) {
  const u = finite ? clamp(progress / FATIGUE_END, 0, 1) : progress;
  const logN = lerp(x0, x1, u);
  const life = finite ? Math.pow(10, logN - x1) : 0;
  const crack = finite ? 0.62 * clamp((life - 0.12) / 0.88, 0, 1) ** 1.8 : 0;
  const broken = finite && progress > FATIGUE_END;
  const deg = 360 * FATIGUE_TURNS * u;
  return { logN, N: Math.pow(10, logN), life, crack, broken, gap: broken ? 10 * clamp((progress - FATIGUE_END) / 0.04, 0, 1) : 0, deg };
}

// ───────────────────────────── creep ─────────────────────────────

export interface CreepParams {
  e0: number;
  e1: number;
  tau: number;
  rate: number;
  tr: number;
}

/** Creep curve of the module: instantaneous, primary, steady-state and tertiary terms. */
export const creepStrain = (c: CreepParams, t: number): number => c.e0 + c.e1 * (1 - Math.exp(-t / c.tau)) + c.rate * t + 0.02 * Math.pow(t / c.tr, 6);

/** Creep rate dε/dt of the same curve. */
export const creepRate = (c: CreepParams, t: number): number => (c.e1 / c.tau) * Math.exp(-t / c.tau) + c.rate + (0.12 / c.tr) * Math.pow(t / c.tr, 5);

/** Drawn creep specimen (10 mm × 50 mm): uniform elongation up to the onset of stage III, then a neck; constant volume. */
export function creepFrame(c: CreepParams, progress: number) {
  const L0 = 50;
  const D0 = 10;
  const eR = creepStrain(c, c.tr);
  const shrink = Math.min(1, 1.2 / eR); // very long strains are drawn shorter
  const at = (t: number) => L0 * (1 + creepStrain(c, t) * shrink);
  const t = progress * c.tr;
  const lf = at(c.tr);
  const lu = at(0.78 * c.tr);
  const ru = (D0 / 2) * Math.sqrt(L0 / lu);
  // neck as wide as about 1.2 diameters; its depth follows from the volume
  const c0 = (ru * ru * (lf - lu)) / (2.4 * ru);
  const x = (2 * ru - Math.sqrt(Math.max(0.2 * ru * ru, 4 * ru * ru - 3 * c0))) / 1.5;
  const f = tensionFrame(L0, D0, lf, 2 * (ru - x), Math.log(lu / L0), (at(t) - L0) / (lf - L0), false);
  return { ...f, t, strain: creepStrain(c, t), rate: creepRate(c, t), eR, notToScale: shrink < 1, broken: progress > 0.992 };
}
