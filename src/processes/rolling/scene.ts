/**
 * Pure geometry + kinematics of the rolling animations (no React).
 *
 * The View draws these frames and the invariant tests probe them, so what is drawn is exactly
 * what is tested: strip surfaces on the roll arcs, A·v constant through the bite, roll surface
 * speed equal to the strip speed at the neutral point, tangent (no-slip) roll trains, ring
 * volume constancy, thread dies rolling the blank without slip and the pierced tube elongating
 * by the area ratio.
 */
import type { FrameProbe } from '../../core/types';
import { arcPts, sampleQuad, type Pt } from '../../core/geometry2d';
import { flowMap, markerXs, section, spinDeg, type FlowMap } from '../../core/kinematics';
import { bisect, clamp, lerp } from '../../core/numeric';
import { bite } from '../../core/tech';
import type { RollingParams, RollingProcessType, RollingSolution } from './index';

export const VIEW = { W: 720, H: 265, cy: 132 };
const { W, cy } = VIEW;

/** Visual entry travel (px) over the whole run: the animation's time scale, faster for higher N. */
export const visualTravel = (p: RollingParams) => 150 * clamp(p.N / 100, 0.25, 6);

export interface Roll {
  c: Pt;
  r: number;
  /** SVG rotate() angle in degrees at the current frame. */
  angle: number;
  role: 'work' | 'backup' | 'intermediate';
}

// ───────────────────────────── flat rolling ─────────────────────────────

export interface FlatScene {
  rt: 'flat_2high' | 'flat_4high' | 'cluster';
  bites: boolean;
  neutralOk: boolean;
  halfH0: number;
  halfHf: number;
  /** Drawn work-roll radius (px). */
  Rd: number;
  rollNotToScale: boolean;
  xStart: number;
  xEnd: number;
  xEntry: number;
  xExit: number;
  /** Half-thickness at the neutral point and its x (null when there is no neutral point in the gap). */
  hnHalf: number;
  xNeutral: number | null;
  map: FlowMap;
  /** Top strip surface along the bite (entry → exit), on the top roll circle. */
  biteTop: Pt[];
  S: number;
  /** Rolls other than the two work rolls, positioned tangent to each other (top half; mirrored below). */
  stack: { c: Pt; r: number; role: Roll['role']; ratio: number }[];
}

export function flatScene(p: RollingParams, sol: RollingSolution): FlatScene {
  const rt = (p.rollType ?? 'flat_2high') as FlatScene['rt'];
  const small = rt !== 'flat_2high';
  // one px/mm scale for the strip; the roll radius is drawn to the same scale when it fits
  let halfH0 = small ? clamp(8 + Math.sqrt(p.h0) * 3, 10, 28) : clamp(10 + Math.sqrt(p.h0) * 4, 14, 40);
  let halfHf = (halfH0 * p.hf) / p.h0;
  if (halfHf < 2.5) {
    halfHf = 2.5;
    halfH0 = Math.min(60, (2.5 * p.h0) / p.hf);
  }
  let k = (2 * halfH0) / p.h0;
  const Rmax = rt === 'flat_2high' ? 85 : rt === 'flat_4high' ? 32 : 16;
  const Rtrue = p.R * k;
  const Rd = Math.max(8, Math.min(Rtrue, Rmax));
  // the bite angle in the drawing must stay well below 90°
  const dHalfMax = 0.45 * Rd;
  if (halfH0 - halfHf > dHalfMax) {
    const f = dHalfMax / (halfH0 - halfHf);
    halfH0 *= f;
    halfHf *= f;
    k *= f;
  }
  const rollNotToScale = Rd < p.R * k - 0.5;
  const dHalf = halfH0 - halfHf;
  const alphaD = Math.acos(1 - dHalf / Rd);
  const xExit = rt === 'flat_2high' ? 390 : 380;
  const xEntry = xExit - Rd * Math.sin(alphaD);
  const xStart = 45;
  const xEnd = W - 30;

  const half = (x: number) => {
    if (x <= xEntry) return halfH0;
    if (x >= xExit) return halfHf;
    const phi = Math.asin(clamp((xExit - x) / Rd, 0, 1));
    return halfHf + Rd * (1 - Math.cos(phi));
  };
  const biteTop = arcPts(xExit, cy - halfHf - Rd, Rd, Math.PI / 2 + alphaD, Math.PI / 2, 20);
  const map = flowMap({ pts: biteTop.map((q) => ({ x: q.x, a: section.plane(2 * half(q.x)) })) });

  const bites = sol.dh <= sol.dhMax * (1 + 1e-9);
  const neutralOk = sol.neutralOk || sol.vfMeasured;
  const hnRatio = sol.neutralOk ? sol.hn / p.hf : 1;
  const hnHalf = halfHf * clamp(hnRatio, 1, halfH0 / halfHf);
  const phiN = Math.acos(clamp(1 - (hnHalf - halfHf) / Rd, -1, 1));
  const xNeutral = bites && sol.neutralOk ? xExit - Rd * Math.sin(phiN) : null;

  // roll stacks (top side; the bottom side is the mirror image)
  const stack: FlatScene['stack'] = [];
  const wc = { x: xExit, y: cy - halfHf - Rd };
  if (rt === 'flat_4high') {
    const Rb = clamp(1.6 * Rd, 26, 60);
    stack.push({ c: { x: xExit, y: wc.y - Rd - Rb }, r: Rb, role: 'backup', ratio: -Rd / Rb });
  } else if (rt === 'cluster') {
    const ri = 1.4 * Rd;
    const rb = 1.15 * ri;
    const b1 = (40 * Math.PI) / 180;
    const b2 = (80 * Math.PI) / 180;
    const ci = [-1, 1].map((s) => ({ x: wc.x + s * Math.sin(b1) * (Rd + ri), y: wc.y - Math.cos(b1) * (Rd + ri) }));
    for (const c of ci) stack.push({ c, r: ri, role: 'intermediate', ratio: -Rd / ri });
    const dx = ci[1].x - wc.x;
    const dy = Math.sqrt(Math.max(0, (ri + rb) ** 2 - dx * dx));
    stack.push({ c: { x: wc.x, y: ci[0].y - dy }, r: rb, role: 'backup', ratio: Rd / rb });
    ci.forEach((c, i) => {
      const s = i === 0 ? -1 : 1;
      stack.push({ c: { x: c.x + s * Math.sin(b2) * (ri + rb), y: c.y - Math.cos(b2) * (ri + rb) }, r: rb, role: 'backup', ratio: Rd / rb });
    });
  }

  return { rt, bites, neutralOk, halfH0, halfHf, Rd, rollNotToScale, xStart, xEnd, xEntry, xExit, hnHalf, xNeutral, map, biteTop, S: 0, stack };
}

export interface FlatFrame {
  sEntry: number;
  /** Roll surface travel (px). */
  sRoll: number;
  workAngle: number;
  rolls: Roll[];
  markers: { x: number; half: number }[];
}

export function flatFrame(sc: FlatScene, S: number, progress: number): FlatFrame {
  const sEntry = sc.bites ? progress * S : 0;
  // no slip at the neutral point: v_r = v_0·h0/h_n  (rolls keep turning and skid when they cannot bite)
  const sRoll = sc.bites ? (sEntry * sc.halfH0) / sc.hnHalf : (progress * S * sc.halfH0) / sc.halfHf;
  const workAngle = spinDeg(sRoll, sc.Rd, { x: 0, y: sc.Rd }, { x: 1, y: 0 }); // top roll: CCW
  const rolls: Roll[] = [
    { c: { x: sc.xExit, y: cy - sc.halfHf - sc.Rd }, r: sc.Rd, angle: workAngle, role: 'work' },
    { c: { x: sc.xExit, y: cy + sc.halfHf + sc.Rd }, r: sc.Rd, angle: -workAngle, role: 'work' },
  ];
  for (const s of sc.stack) {
    rolls.push({ c: s.c, r: s.r, angle: workAngle * s.ratio, role: s.role });
    rolls.push({ c: { x: s.c.x, y: 2 * cy - s.c.y }, r: s.r, angle: -workAngle * s.ratio, role: s.role });
  }
  const half = (x: number) => {
    if (x <= sc.xEntry) return sc.halfH0;
    if (x >= sc.xExit) return sc.halfHf;
    const phi = Math.asin(clamp((sc.xExit - x) / sc.Rd, 0, 1));
    return sc.halfHf + sc.Rd * (1 - Math.cos(phi));
  };
  const xMax = sc.bites ? sc.xEnd : sc.xEntry;
  const markers = markerXs(sc.map, sEntry, 24, sc.xStart + 2, xMax - 2).map((x) => ({ x, half: half(x) }));
  return { sEntry, sRoll, workAngle, rolls, markers };
}

/** Outline of the strip (closed path points) for the current scene. */
export function flatStripOutline(sc: FlatScene): Pt[] {
  const top: Pt[] = [{ x: sc.xStart, y: cy - sc.halfH0 }];
  if (sc.bites) {
    top.push(...sc.biteTop, { x: sc.xEnd, y: cy - sc.halfHf });
  } else {
    top.push({ x: sc.xEntry, y: cy - sc.halfH0 });
  }
  const bottom = top.map((q) => ({ x: q.x, y: 2 * cy - q.y })).reverse();
  return [...top, ...bottom];
}

// ───────────────────────────── tandem mill ─────────────────────────────

export interface TandemScene {
  ns: number;
  /** Thickness before the mill and after every stand (mm). */
  h: number[];
  y0: number;
  /** Work and back-up roll radius. */
  R: number;
  Rb: number;
  /** Stand positions, half thicknesses before, between and after the stands. */
  X: number[];
  hs: number[];
  top: Pt[];
  map: FlowMap;
  halfAt: (x: number) => number;
}

/** Thicknesses before the mill and after each stand; stands without an entered thickness share the reduction equally. */
export function tandemSchedule(p: Pick<RollingParams, 'h0' | 'hf' | 'nStands' | 'hStands'>): number[] {
  const ns = p.nStands ?? 4;
  const h = Array.from({ length: ns + 1 }, (_, i) => (i === 0 ? p.h0 : i === ns ? p.hf : (p.hStands?.[i - 1] ?? 0)));
  for (let i = 1, last = 0; i <= ns; i++) {
    if (!(h[i] > 0)) continue;
    for (let j = last + 1; j < i; j++) h[j] = h[last] * Math.pow(h[i] / h[last], (j - last) / (i - last));
    last = i;
  }
  return h;
}

export function tandemScene(p: RollingParams): TandemScene {
  const ns = p.nStands ?? 4;
  const h = tandemSchedule(p);
  const half0 = clamp(12 + Math.sqrt(p.h0) * 3.4, 14, 30);
  const y0 = 180;
  const R = clamp(42 - ns * 3, 22, 33);
  const X = Array.from({ length: ns }, (_, i) => lerp(150, 622, i / Math.max(1, ns - 1)));
  const hs = Array.from({ length: ns + 1 }, (_, i) => Math.max(2.2, (half0 * h[i]) / p.h0));
  const bites = X.map((x, i) => bite(x, y0, hs[i], hs[i + 1], R, 10));
  const top: Pt[] = [{ x: 16, y: y0 - hs[0] }];
  const prof: { x: number; a: number }[] = [];
  bites.forEach((b) => {
    top.push(...b.top);
    for (const q of b.top) prof.push({ x: q.x, a: y0 - q.y });
  });
  top.push({ x: 744, y: y0 - hs[ns] });
  const halfAt = (x: number) => {
    for (let i = 0; i < ns; i++) if (x <= X[i]) return bites[i].half(x);
    return hs[ns];
  };
  return { ns, h, y0, R, Rb: Math.min(R * 1.5, (y0 - 8 - half0) / 2 - R), X, hs, top, map: flowMap({ pts: prof }, 4), halfAt };
}

/** Entry travel (px) and the turn of the work rolls (SVG degrees of the lower one): every stand runs faster by its thickness ratio. */
export function tandemFrame(p: RollingParams, progress: number) {
  const { ns, hs, R } = tandemScene(p);
  const travel = progress * 300;
  return { travel, deg: Array.from({ length: ns }, (_, i) => (((travel * (hs[0] / hs[i + 1])) / 1.02 / R) * 180) / Math.PI % 36000) };
}

// ───────────────────────────── shape rolling ─────────────────────────────

export interface ShapeScene {
  bloomHalf: number;
  webHalf: number;
  flangeHalf: number;
  rS: number;
  xExit: number;
  xEntry: number;
  biteTop: Pt[];
  /** Elongation from the drawn sections (bloom area / I-section area). */
  lambda: number;
  inset: { bloom: Pt[]; beam: Pt[]; grooveTop: Pt[]; grooveBot: Pt[] };
  map: FlowMap;
}

export function shapeScene(p: RollingParams): ShapeScene {
  const bloomHalf = clamp(10 + Math.sqrt(p.h0) * 4, 18, 40);
  const webHalf = clamp((bloomHalf * p.hf) / p.h0, 5, bloomHalf * 0.8);
  const flangeHalf = bloomHalf * 0.96;
  const rS = 52;
  const dHalf = Math.min(bloomHalf - webHalf, 0.45 * rS);
  const alpha = Math.acos(1 - dHalf / rS);
  const xExit = 300;
  const xEntry = xExit - rS * Math.sin(alpha);
  const biteTop = arcPts(xExit, cy - (bloomHalf - dHalf) - rS, rS, Math.PI / 2 + alpha, Math.PI / 2, 16);

  // inset cross-sections (px, centred at 0,0): bloom rectangle → I-beam in the groove
  const bH = 42; // half-height of bloom and beam
  const bW = 30; // bloom half-width
  const fW = 40; // flange half-width (beam spreads sideways)
  const tF = 11; // flange thickness
  const tW = clamp(((p.hf / p.h0) * bH) / 2.4, 3, 12); // half web thickness
  const bloom: Pt[] = [
    { x: -bW, y: -bH },
    { x: bW, y: -bH },
    { x: bW, y: bH },
    { x: -bW, y: bH },
  ];
  // In a 2-high groove pass the beam lies as an "H": vertical flanges left/right, horizontal web.
  // The tongue of each roll enters between the flanges and forms the web from above / below.
  const beam: Pt[] = [
    { x: -fW, y: -bH },
    { x: -fW + tF, y: -bH },
    { x: -fW + tF, y: -tW },
    { x: fW - tF, y: -tW },
    { x: fW - tF, y: -bH },
    { x: fW, y: -bH },
    { x: fW, y: bH },
    { x: fW - tF, y: bH },
    { x: fW - tF, y: tW },
    { x: -fW + tF, y: tW },
    { x: -fW + tF, y: bH },
    { x: -fW, y: bH },
  ];
  const grooveTop: Pt[] = [
    { x: -fW - 28, y: -bH - 26 },
    { x: fW + 28, y: -bH - 26 },
    { x: fW + 28, y: -2 },
    { x: fW, y: -2 },
    { x: fW, y: -bH },
    { x: fW - tF, y: -bH },
    { x: fW - tF, y: -tW },
    { x: -fW + tF, y: -tW },
    { x: -fW + tF, y: -bH },
    { x: -fW, y: -bH },
    { x: -fW, y: -2 },
    { x: -fW - 28, y: -2 },
  ];
  const grooveBot = grooveTop.map((q) => ({ x: q.x, y: -q.y }));
  const area = (pts: Pt[]) => {
    let s = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      s += a.x * b.y - b.x * a.y;
    }
    return Math.abs(s) / 2;
  };
  const lambda = Math.max(1.05, area(bloom) / area(beam));
  // markers: average section shrinks by λ across the bite
  const pts = biteTop.map((q, i) => ({ x: q.x, a: 1 - ((1 - 1 / lambda) * i) / (biteTop.length - 1) }));
  return { bloomHalf, webHalf: bloomHalf - dHalf, flangeHalf, rS, xExit, xEntry, biteTop, lambda, inset: { bloom, beam, grooveTop, grooveBot }, map: flowMap({ pts }) };
}

export function shapeFrame(sc: ShapeScene, S: number, progress: number) {
  const sEntry = progress * S;
  const sRoll = (sEntry * sc.lambda) / 1.03; // roll surface slightly slower than the exit bar (forward slip)
  const angle = spinDeg(sRoll, sc.rS, { x: 0, y: sc.rS }, { x: 1, y: 0 });
  const markers = markerXs(sc.map, sEntry, 24, 42, W - 32);
  return { sEntry, angle, markers };
}

// ───────────────────────────── ring rolling ─────────────────────────────

export interface RingFrame {
  main: Roll;
  ring: { c: Pt; Ro: number; Ri: number; angle: number };
  mandrel: Roll;
  wallPx: number;
  wall0Px: number;
  /** Current wall thickness (mm). */
  wallMm: number;
}

export function ringFrame(p: RollingParams, progress: number): RingFrame {
  const rMain = 64;
  const xMain = 150;
  let wall0Px = clamp(14 + p.h0 * 0.5, 18, 40);
  const wallFPx0 = (wall0Px * p.hf) / p.h0;
  let Rm0 = Math.max(46 - wall0Px / 2, wall0Px / 2 + 18);
  // fit the final ring: Rm·t = const ⇒ Rm,f = Rm0·h0/hf
  const RoMax = 98;
  const RmF = (Rm0 * p.h0) / p.hf;
  if (RmF + wallFPx0 / 2 > RoMax) {
    const f = RoMax / (RmF + wallFPx0 / 2);
    wall0Px *= f;
    Rm0 *= f;
  }
  const t = progress;
  const wallPx = wall0Px * (1 - t * (1 - p.hf / p.h0)); // constant mandrel feed
  const Rm = (Rm0 * wall0Px) / wallPx; // volume constancy (ring height held by the axial rolls)
  const Ro = Rm + wallPx / 2;
  const Ri = Rm - wallPx / 2;
  const c = { x: xMain + rMain + Ro, y: cy };
  const rMan = clamp(Ri * 0.42, 7, 22);
  const man = { x: c.x - Ri + rMan, y: cy };
  // ring surface travel (the main roll drives the ring by friction)
  const sRing = progress * 2 * Math.PI * 46 * 1.4;
  const Ro0 = Rm0 + wall0Px / 2;
  const RoAvg = 0.5 * (Ro0 + Ro);
  const RiAvg = 0.5 * (Rm0 - wall0Px / 2 + Ri);
  return {
    main: { c: { x: xMain, y: cy }, r: rMain, angle: spinDeg(sRing, rMain, { x: rMain, y: 0 }, { x: 0, y: 1 }), role: 'work' },
    ring: { c, Ro, Ri, angle: spinDeg(sRing, RoAvg, { x: -RoAvg, y: 0 }, { x: 0, y: 1 }) },
    mandrel: { c: man, r: rMan, angle: spinDeg((sRing * RiAvg) / RoAvg, rMan, { x: -rMan, y: 0 }, { x: 0, y: 1 }), role: 'intermediate' },
    wallPx,
    wall0Px,
    wallMm: p.h0 - progress * (p.h0 - p.hf),
  };
}

/** Annulus as one keyhole polygon (outer CCW, inner CW) so the shoelace area is π(Ro² − Ri²). */
export function annulusPts(c: Pt, Ro: number, Ri: number, n = 72): Pt[] {
  const outer = arcPts(c.x, c.y, Ro, 0, 2 * Math.PI, n);
  const inner = arcPts(c.x, c.y, Ri, 2 * Math.PI, 0, n);
  return [...outer, ...inner];
}

// ───────────────────────────── thread rolling ─────────────────────────────

export interface ThreadFrame {
  /** Blank centre. */
  c: Pt;
  rBlank: number;
  rRoot: number;
  rMajor: number;
  /** Current root and crest radii (penetration grows on the die entry ramps). */
  rRootNow: number;
  rMajorNow: number;
  /** Thread pitch (px): 60° grooves that just meet at the full depth. */
  pitch: number;
  blankAngle: number;
  /** Moving (top) die translation. */
  topShift: number;
  /** Die faces in world coordinates, as polylines (top face y increases toward the blank). */
  topFace: Pt[];
  botFace: Pt[];
  dieLen: number;
  ramp: number;
  schematic: boolean;
}

/** Mean r² of a rod with 60° V-grooves from the crest rc down to the root rr (volume per unit length / π). */
const threadedR2 = (rc: number, rr: number, pitch: number) => rc * rc - (2 * (rc - (rc - rr) / 3) * (rc - rr) ** 2) / (Math.sqrt(3) * pitch);

/** Volume constancy of a symmetric thread: the blank has the pitch diameter, so the crest rises as far as the root sinks. */
export const threadOf = (p: Pick<RollingParams, 'h0' | 'hf'>) => ({ crest: 2 * p.h0 - p.hf, depth: p.h0 - p.hf });

export function threadFrame(p: RollingParams, progress: number): ThreadFrame {
  const rBlank = clamp(18 + Math.sqrt(p.h0) * 3.8, 22, 42);
  const ratio = clamp(p.hf / p.h0, 0.6, 0.98);
  const schematic = ratio !== p.hf / p.h0;
  const rRoot = rBlank * ratio;
  const rMajor = threadOf({ h0: rBlank, hf: rRoot }).crest;
  const x0 = 200;
  const travel = 250;
  const xc = progress * travel; // blank centre moves at v/2 ...
  const topShift = 2 * xc; // ... while the moving die moves at v (no slip on the stationary die)
  const ramp = 0.35 * travel;
  const pen = clamp(xc / ramp, 0, 1);
  const rRootNow = rBlank - pen * (rBlank - rRoot);
  // the metal pressed out of the grooves rises between them: the crest follows from the constant volume, not from the infeed
  const pitch = (2 * (rMajor - (rMajor - rRoot) / 3) * (rMajor - rRoot) ** 2) / (Math.sqrt(3) * (rMajor * rMajor - rBlank * rBlank));
  const rMajorNow = pen >= 1 ? rMajor : pen <= 0 ? rBlank : bisect((rc) => threadedR2(rc, rRootNow, pitch) - rBlank * rBlank, rBlank, rMajor);
  const dieLen = travel + 40;
  // stationary bottom die: entry ramp at its left end (x0 .. x0+ramp)
  const botFace: Pt[] = [
    { x: x0 - 20, y: cy + rBlank },
    { x: x0, y: cy + rBlank },
    { x: x0 + ramp, y: cy + rRoot },
    { x: x0 + dieLen, y: cy + rRoot },
  ];
  // moving top die: its ramp is at its right end (the blank starts there and moves left relative to it)
  const topLocal: Pt[] = [
    { x: x0 - dieLen, y: cy - rRoot },
    { x: x0 - ramp, y: cy - rRoot },
    { x: x0, y: cy - rBlank },
    { x: x0 + 20, y: cy - rBlank },
  ];
  const topFace = topLocal.map((q) => ({ x: q.x + topShift, y: q.y }));
  return {
    c: { x: x0 + xc, y: cy },
    rBlank,
    rRoot,
    rMajor,
    rRootNow,
    rMajorNow,
    pitch,
    blankAngle: (xc / rBlank) * (180 / Math.PI), // rolls to the right ⇒ clockwise
    topShift,
    topFace,
    botFace,
    dieLen,
    ramp,
    schematic,
  };
}

/** y of a die face polyline at x (linear interpolation, clamped at the ends). */
export function faceY(face: Pt[], x: number): number {
  if (x <= face[0].x) return face[0].y;
  for (let i = 1; i < face.length; i++) {
    if (x <= face[i].x) {
      const a = face[i - 1];
      const b = face[i];
      return a.y + ((b.y - a.y) * (x - a.x)) / (b.x - a.x || 1);
    }
  }
  return face[face.length - 1].y;
}

// ───────────────────────────── rotary tube piercing ─────────────────────────────

export interface PiercingScene {
  rB: number;
  rO: number;
  rP: number;
  lambda: number;
  schematic: boolean;
  xContact: number;
  xGorge: number;
  xTip: number;
  xOgiveEnd: number;
  xZoneEnd: number;
  rollProfile: Pt[]; // (x, r) inner surface of the barrel roll
  ogive: Pt[]; // (x, r)
  tail0: number;
  feed: number;
  betaDeg: number;
}

/** The pierced shell: about 5 % wider than the billet, with the wall `hf`; at `tMax` it would be as heavy as the billet. */
export function shellOf(p: Pick<RollingParams, 'h0' | 'hf'>): { D: number; bore: number; lambda: number; tMax: number } {
  const D = 1.05 * p.h0;
  const bore = D - 2 * p.hf;
  return { D, bore, lambda: p.h0 ** 2 / (D ** 2 - bore ** 2), tMax: (D - Math.sqrt(D ** 2 - p.h0 ** 2)) / 2 };
}

export function piercingScene(p: RollingParams): PiercingScene {
  const rB = clamp(20 + Math.sqrt(p.h0) * 3, 24, 40);
  const rO = rB * 1.05;
  const wallWanted = (2 * rB * p.hf) / p.h0;
  // the tube area must stay below the billet area
  const wallMax = rO - Math.sqrt(rO * rO - (rB * rB) / 1.15);
  const wall = clamp(wallWanted, 4, wallMax);
  const schematic = Math.abs(wall - wallWanted) > 0.5;
  const rP = rO - wall;
  const lambda = (rB * rB) / (rO * rO - rP * rP);
  const xGorge = 300;
  const rollProfile: Pt[] = [
    { x: 200, y: rB + 8 },
    { x: xGorge, y: rB * 0.9 },
    { x: 410, y: rO },
    { x: 430, y: rO + 6 },
  ];
  const tC = 8 / (8 + 0.1 * rB);
  const xContact = 200 + 100 * tC;
  const xTip = 288;
  const ogive = sampleQuad({ x: xTip, y: 0 }, { x: xTip + 28, y: rP }, { x: xTip + 75, y: rP }, 14);
  return {
    rB,
    rO,
    rP,
    lambda,
    schematic,
    xContact,
    xGorge,
    xTip,
    xOgiveEnd: xTip + 75,
    xZoneEnd: 410,
    rollProfile,
    ogive,
    tail0: 60,
    feed: 140,
    betaDeg: 8,
  };
}

const rAt = (profile: Pt[], x: number) => faceY(profile, x);

export interface PiercingFrame {
  tail: number;
  front: number;
  /** Upper half-section of the workpiece as (x, r) points: outer profile tail→front, inner front→tail. */
  outer: Pt[];
  inner: Pt[];
  /** Rotation of billet/tube about its axis (rad). */
  theta: number;
  rollAngle: number;
}

export function piercingFrame(sc: PiercingScene, progress: number): PiercingFrame {
  const xb = progress * sc.feed;
  const tail = sc.tail0 + xb;
  const front = sc.xZoneEnd + sc.lambda * xb;
  const outer: Pt[] = [{ x: tail, y: sc.rB }, { x: sc.xContact, y: sc.rB }];
  for (let i = 1; i <= 24; i++) {
    const x = sc.xContact + ((sc.xZoneEnd - sc.xContact) * i) / 24;
    outer.push({ x, y: Math.min(sc.rB, rAt(sc.rollProfile, x)) });
  }
  // after the gorge the tube follows the expanding roll up to r_O
  for (const q of outer) if (q.x >= sc.xGorge) q.y = rAt(sc.rollProfile, q.x);
  outer.push({ x: front, y: sc.rO });
  const inner: Pt[] = [{ x: front, y: sc.rP }, { x: sc.xOgiveEnd, y: sc.rP }, ...[...sc.ogive].reverse().slice(1), { x: tail, y: 0 }];
  const beta = (sc.betaDeg * Math.PI) / 180;
  const theta = xb / (sc.rB * Math.tan(beta)); // helical feed: axial advance rB·tanβ per radian
  return { tail, front, outer, inner, theta, rollAngle: (-theta * sc.rB) / 46 };
}

/** Half-section polygon (x, y) above the axis for revolving about y = cy. */
export function piercingHalfSection(f: PiercingFrame): Pt[] {
  return [...f.outer, ...f.inner].map((q) => ({ x: q.x, y: cy - q.y }));
}

// ───────────────────────────── frame probe ─────────────────────────────

export function rollingProbe(rt: RollingProcessType, p: RollingParams, sol: RollingSolution, progress: number): FrameProbe {
  const S = visualTravel(p);
  if (rt === 'flat_2high' || rt === 'flat_4high' || rt === 'cluster') {
    const sc = flatScene(p, sol);
    const f = flatFrame(sc, S, progress);
    const top = f.rolls[0];
    const gaps: Record<string, number> = {};
    if (sc.bites) {
      gaps.biteOnTopRoll = Math.max(...sc.biteTop.map((q) => Math.abs(Math.hypot(q.x - top.c.x, q.y - top.c.y) - top.r)));
    } else {
      gaps.stripFrontOnRoll = Math.hypot(sc.xEntry - top.c.x, cy - sc.halfH0 - top.c.y) - top.r;
    }
    // every roll in a stack touches its neighbour (no gaps, no overlaps)
    const tops = f.rolls.filter((r) => r.c.y < cy);
    tops.forEach((r, i) => {
      if (r.role === 'work') return;
      const touching = tops.filter((o) => o !== r && Math.abs(Math.hypot(o.c.x - r.c.x, o.c.y - r.c.y) - (o.r + r.r)) < 0.75);
      gaps[`stack${i}`] = touching.length > 0 ? 0 : 99;
    });
    return { phase: sc.bites ? 'rolling' : 'no-bite', gaps, rigid: { workRoll: sc.Rd } };
  }
  if (rt === 'ring') {
    const f = ringFrame(p, progress);
    return {
      material: [{ pts: annulusPts(f.ring.c, f.ring.Ro, f.ring.Ri), kind: 'plane' }],
      gaps: {
        mainRoll: Math.hypot(f.ring.c.x - f.main.c.x, 0) - f.ring.Ro - f.main.r,
        mandrel: f.ring.Ri - Math.hypot(f.mandrel.c.x - f.ring.c.x, 0) - f.mandrel.r,
      },
      rigid: { mainRoll: f.main.r },
    };
  }
  if (rt === 'thread') {
    const f = threadFrame(p, progress);
    return {
      gaps: { topDie: f.c.y - f.rRootNow - faceY(f.topFace, f.c.x), bottomDie: faceY(f.botFace, f.c.x) - (f.c.y + f.rRootNow) },
      rigid: { ramp: f.ramp, topDieDrop: f.topFace[0].y - f.topFace[f.topFace.length - 1].y },
      schematic: f.schematic,
    };
  }
  if (rt === 'piercing') {
    const sc = piercingScene(p);
    const f = piercingFrame(sc, progress);
    return {
      material: [{ pts: piercingHalfSection(f), kind: 'revolve', axisY: cy }],
      front: f.front,
      rigid: { plug: sc.rP },
      schematic: sc.schematic,
    };
  }
  if (rt === 'tandem') {
    return { phase: 'tandem', front: progress * 100 };
  }
  const sc = shapeScene(p);
  return { rigid: { roll: sc.rS }, front: shapeFrame(sc, S, progress).sEntry };
}
