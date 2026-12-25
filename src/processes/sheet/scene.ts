/**
 * Pure geometry + kinematics of the sheet-metal animations (no React).
 * Each function returns what the view draws, so the physics tests probe exactly the drawing.
 */
import { arcPts, offsetPath, polylineLength, sampleQuad, type Pt } from '../../core/geometry2d';
import { EASE, timeline } from '../../core/kinematics';
import { DEG, bisect, clamp, lerp } from '../../core/numeric';

export const VIEW = { W: 720, H: 235, cx: 360 };
const { cx } = VIEW;

// ───────────────────────────── shearing (blanking) ─────────────────────────────

export const shearTimeline = timeline([
  { name: 'approach', share: 0.12, ease: EASE.inOut },
  { name: 'penetrate', share: 0.33 },
  { name: 'fracture', share: 0.1 },
  { name: 'push', share: 0.45 },
] as const);

export interface ShearFrame {
  phase: string;
  punchBottom: number;
  /** One connected polygon (stock + slug) before fracture. */
  sheet?: Pt[];
  /** After fracture: the two stock pieces and the slug. */
  stock?: Pt[][];
  slug?: Pt[];
  cracks: Pt[][];
  dieL: number;
  dieR: number;
  punchL: number;
  punchR: number;
  yTop: number;
  tPx: number;
}

export function shearFrame(slugW: number, clearPx: number, tPx: number, progress: number): ShearFrame {
  const at = shearTimeline.at(progress);
  const yTop = 126 - tPx / 2;
  const yBot = yTop + tPx;
  const punchL = cx - slugW / 2;
  const punchR = cx + slugW / 2;
  const dieL = punchL - clearPx;
  const dieR = punchR + clearPx;
  const penMax = 0.35 * tPx;
  const pen = penMax * shearTimeline.u(progress, 'penetrate');
  const approachGap = 18 * (1 - shearTimeline.e(progress, 'approach'));
  const crack = shearTimeline.u(progress, 'fracture');
  const push = shearTimeline.u(progress, 'push') * (tPx + 26);
  const base = { phase: at.name, dieL, dieR, punchL, punchR, yTop, tPx };
  if (at.name === 'approach' || at.name === 'penetrate' || (at.name === 'fracture' && crack < 1)) {
    // rollover + burnish: the punch sinks into the sheet, material bends down into the die opening
    const r = Math.min(pen * 1.4, clearPx + 3);
    const sheet: Pt[] = [
      { x: 110, y: yTop },
      { x: punchL - r, y: yTop },
      { x: punchL, y: yTop + pen },
      { x: punchR, y: yTop + pen },
      { x: punchR + r, y: yTop },
      { x: 610, y: yTop },
      { x: 610, y: yBot },
      { x: dieR, y: yBot },
      { x: dieR - r * 0.4, y: yBot + pen * 0.9 },
      { x: dieL + r * 0.4, y: yBot + pen * 0.9 },
      { x: dieL, y: yBot },
      { x: 110, y: yBot },
    ];
    const cracks: Pt[][] = [];
    if (crack > 0) {
      // cracks run from the punch and the die edges across the clearance and meet
      for (const s of [-1, 1]) {
        const xp = s < 0 ? punchL : punchR;
        const xd = s < 0 ? dieL : dieR;
        const y0 = yTop + pen;
        const y1 = yBot + pen * 0.9;
        const m = { x: lerp(xp, xd, 0.5), y: lerp(y0, y1, 0.5) };
        cracks.push([
          { x: xp, y: y0 + tPx * 0.12 },
          { x: lerp(xp, m.x, crack), y: lerp(y0 + tPx * 0.12, m.y, crack) },
        ]);
        cracks.push([
          { x: xd, y: y1 - tPx * 0.1 },
          { x: lerp(xd, m.x, crack), y: lerp(y1 - tPx * 0.1, m.y, crack) },
        ]);
      }
    }
    return { ...base, punchBottom: at.name === 'approach' ? yTop - approachGap : yTop + pen, sheet, cracks };
  }
  // separated: the blank (slug) is die-opening wide at its burnished bottom, punch-wide at the top
  const dy = pen + push;
  const slug: Pt[] = [
    { x: punchL, y: yTop + dy },
    { x: punchR, y: yTop + dy },
    { x: dieR, y: yBot + dy - 0.35 * tPx },
    { x: dieR, y: yBot + dy },
    { x: dieL, y: yBot + dy },
    { x: dieL, y: yBot + dy - 0.35 * tPx },
  ];
  const stock: Pt[][] = [
    [
      { x: 110, y: yTop },
      { x: punchL, y: yTop },
      { x: punchL, y: yTop + 0.35 * tPx },
      { x: dieL, y: yBot },
      { x: 110, y: yBot },
    ],
    [
      { x: punchR, y: yTop },
      { x: 610, y: yTop },
      { x: 610, y: yBot },
      { x: dieR, y: yBot },
      { x: punchR, y: yTop + 0.35 * tPx },
    ],
  ];
  return { ...base, punchBottom: yTop + dy, slug, stock, cracks: [] };
}

// ───────────────────────────── V-die bending ─────────────────────────────

export const bendTimeline = timeline([
  { name: 'approach', share: 0.1, ease: EASE.inOut },
  { name: 'bend', share: 0.7 },
  { name: 'unload', share: 0.2, ease: EASE.inOut },
] as const);

export interface VBendScene {
  /** Half die opening between the shoulder tangent points and the shoulder radius (px). */
  halfSpan: number;
  rs: number;
  /** Die top surface. */
  yDie: number;
  thetaMax: number;
  thetaFinal: number;
  /** Centreline radius on the punch nose, nose radius, sheet thickness (px). */
  Rc: number;
  rNose: number;
  tPx: number;
  wingLen: number;
  dieAngle: number;
  /** px per mm when opening, radius and thickness share one scale. */
  k?: number;
}

/**
 * Air bending over a V-die with rounded shoulders. θ = wing angle from the horizontal (half the bend angle α).
 * Opening, nose radius and thickness are drawn to scale whenever that geometry can be bent; `tPx` is the fallback thickness.
 */
export function vbendScene(alphaDeg: number, dAlphaDeg: number, Wdie: number, Ri: number, t: number, tPx: number): VBendScene {
  const aHalf = clamp(alphaDeg / 2, 1, 80) * DEG;
  const halfSpan = Math.max(22, Math.min(122, 120 / Math.tan(aHalf)));
  const k = (2 * halfSpan) / Math.max(Wdie, 1e-9);
  const rs = Math.min(7, halfSpan * 0.12);
  // the straight legs between nose and shoulders must not vanish at the final angle
  const fits = (r: number, tt: number) => (rs + r + tt) * Math.sin(aHalf) < 0.94 * halfSpan;
  const trueScale = t * k >= 4 && t * k <= 30 && fits(Ri * k, t * k);
  const tp = trueScale ? t * k : clamp(tPx, 3, 0.3 * halfSpan);
  const rNose = trueScale ? Ri * k : clamp((Ri / Math.max(t, 1e-6)) * tp, 2, Math.max(2, (0.9 * halfSpan) / Math.max(Math.sin(aHalf), 0.35) - rs - tp));
  const thetaFinal = clamp((alphaDeg - Math.max(0, dAlphaDeg)) / 2, 0, alphaDeg / 2) * DEG;
  const Rc = rNose + tp / 2;
  const leg = (halfSpan - (rs + tp / 2 + Rc) * Math.sin(aHalf)) / Math.cos(aHalf);
  return {
    halfSpan,
    rs,
    yDie: 118,
    thetaMax: aHalf,
    thetaFinal,
    Rc,
    rNose,
    tPx: tp,
    wingLen: Math.max(halfSpan + 44, Rc * aHalf + leg + 22),
    dieAngle: Math.min(84 * DEG, aHalf + 4 * DEG),
    k: trueScale ? k : undefined,
  };
}

/** Height of the bend centre for wing angle θ: the wings touch the nose circle and both shoulder radii. */
const bendCentreY = (sc: VBendScene, th: number, Rc = sc.Rc) => sc.yDie + sc.rs + (sc.halfSpan * Math.sin(th) - (sc.rs + sc.tPx / 2) - Rc) / Math.cos(th);

/** Length of the straight leg between the nose and the shoulder contact: the lever arm of the bending moment. */
export const vLever = (sc: VBendScene, th: number) => Math.max(1e-6, (sc.halfSpan - (sc.rs + sc.tPx / 2 + sc.Rc) * Math.sin(th)) / Math.cos(th));

export interface VBendFrame {
  phase: string;
  theta: number;
  centre: Pt;
  /** Sheet centreline (polyline): left free end → left shoulder → bend arc → right shoulder → right free end. */
  sheet: Pt[];
  /** Punch nose centre (moves with the ram; leaves the sheet during unloading). */
  nose: Pt;
  /** Centreline radius of the bend now (grows on unloading, the arc length stays). */
  rho: number;
}

/** Wing angle when the punch has made the fraction u of its working stroke (constant ram speed). */
export function vTheta(sc: VBendScene, u: number): number {
  if (u <= 0) return 0;
  if (u >= 1) return sc.thetaMax;
  const target = lerp(bendCentreY(sc, 0), bendCentreY(sc, sc.thetaMax), u);
  return bisect((th) => bendCentreY(sc, th) - target, 0, sc.thetaMax);
}

export function vbendFrame(sc: VBendScene, progress: number): VBendFrame {
  const at = bendTimeline.at(progress);
  const y0 = bendCentreY(sc, 0);
  const yMax = bendCentreY(sc, sc.thetaMax);
  let theta = 0;
  let noseY: number;
  let rho = sc.Rc;
  if (at.name === 'approach') {
    noseY = y0 - 40 * (1 - at.e);
  } else if (at.name === 'bend') {
    noseY = lerp(y0, yMax, at.u);
    theta = vTheta(sc, at.u);
  } else {
    theta = lerp(sc.thetaMax, sc.thetaFinal, Math.min(1, at.e * 3));
    rho = theta > 1e-6 ? (sc.Rc * sc.thetaMax) / theta : sc.Rc;
    noseY = yMax - at.e * 0.45 * (yMax - y0 + 60);
  }
  const yc = bendCentreY(sc, theta, rho);
  const c = { x: cx, y: yc };
  const arc = arcPts(cx, yc, rho, Math.PI / 2 + theta, Math.PI / 2 - theta, 24);
  const dir = { x: Math.cos(theta), y: Math.sin(theta) };
  const tl = arc[0];
  const tr = arc[arc.length - 1];
  const free = sc.wingLen - rho * theta;
  const left = { x: tl.x - dir.x * free, y: tl.y - dir.y * free };
  const right = { x: tr.x + dir.x * free, y: tr.y - dir.y * free };
  // the punch nose can never be inside the (opened) bend
  const yNoseMax = yc + rho - sc.tPx / 2 - sc.rNose;
  return { phase: at.name, theta, centre: c, sheet: [left, ...arc, right], nose: { x: cx, y: Math.min(noseY, yNoseMax) }, rho };
}

// ───────────────────────────── wiping die ─────────────────────────────

export interface WipeFrame {
  phase: string;
  /** Flange angle now (rad) and the bend angle the tool reaches. */
  phi: number;
  phiTarget: number;
  sheet: Pt[];
  /** Wiping punch: left face, bottom face, corner radius. */
  toolX: number;
  toolBottom: number;
  toolR: number;
  /** Die corner centre; die face and top. */
  corner: Pt;
  xFace: number;
  yDie: number;
  /** Straight length between die corner and punch corner (lever arm), px. */
  lever: number;
}

/** Edge bending: the punch corner wipes the flange round the die corner with a clearance of one thickness. */
export function wipeFrame(alphaDeg: number, dAlphaDeg: number, Wdie: number, rCorner: number, tPx: number, progress: number): WipeFrame {
  const at = bendTimeline.at(progress);
  const phiTarget = clamp(alphaDeg, 1, 90) * DEG; // a wiping die cannot bend past 90°
  const phiFinal = clamp(phiTarget - Math.max(0, dAlphaDeg) * DEG * (phiTarget / Math.max(1e-6, alphaDeg * DEG)), 0, phiTarget);
  const xFace = 320;
  const yDie = 122;
  const toolR = Math.max(5, tPx * 0.5);
  const toolX = xFace + tPx; // clearance = t
  const D = { x: xFace - rCorner, y: yDie + rCorner };
  const rho1 = rCorner + tPx / 2;
  const rho2 = toolR + tPx / 2;
  const Px = toolX + toolR;
  const armLen = clamp(62 + Math.sqrt(Wdie) * 9, 84, 120) + rho1;
  const y0 = yDie - tPx; // punch face just touches the sheet
  const phiOf = (dy: number) => (dy <= 0 ? 0 : wallAngle(D, rho1, { x: Px, y: y0 + dy - toolR }, rho2));
  const dy90 = D.y - (y0 - toolR);
  const full = phiTarget >= 90 * DEG - 1e-9;
  const dyMax = full ? dy90 + (armLen - (rho1 * Math.PI) / 2) * 0.7 : bisect((d) => phiOf(d) - phiTarget, 0, dy90);
  let dy: number;
  let phi: number;
  if (at.name === 'approach') {
    dy = -30 * (1 - at.e);
    phi = 0;
  } else if (at.name === 'bend') {
    dy = at.u * dyMax;
    phi = phiOf(dy);
  } else {
    dy = dyMax - at.e * (dyMax + 30);
    phi = Math.min(lerp(phiTarget, phiFinal, Math.min(1, at.e * 3)), phiTarget);
  }
  const rho = at.name === 'unload' && phi > 1e-6 ? (rho1 * phiTarget) / phi : rho1;
  // sheet centreline: flat on the die, round the die corner, then the flange
  const arc = arcPts(D.x, yDie - tPx / 2 + rho, rho, -Math.PI / 2, -Math.PI / 2 + phi, 16);
  const end = arc[arc.length - 1];
  const flange = armLen - rho * phi;
  const sheet = [{ x: 118, y: yDie - tPx / 2 }, ...arc, { x: end.x + Math.cos(phi) * flange, y: end.y + Math.sin(phi) * flange }];
  const dx = Px - D.x;
  const lever = Math.max(1e-6, phi < 90 * DEG - 1e-6 ? (dx - (rho1 + rho2) * Math.sin(phi)) / Math.cos(phi) : 0);
  return { phase: at.name, phi, phiTarget, sheet, toolX, toolBottom: y0 + dy, toolR, corner: D, xFace, yDie, lever };
}

// ───────────────────────────── three-roll bending ─────────────────────────────

export const rollBendTimeline = timeline([
  { name: 'approach', share: 0.12, ease: EASE.inOut },
  { name: 'set', share: 0.13, ease: EASE.inOut },
  { name: 'feed', share: 0.6 },
  { name: 'unload', share: 0.15, ease: EASE.inOut },
] as const);

export interface RollBendFrame {
  phase: string;
  /** Plate centreline (polyline). */
  plate: Pt[];
  /** Material tick marks along the plate (arc-length positions). */
  ticks: Pt[];
  bottomRolls: { c: Pt; r: number; angle: number }[];
  topRoll: { c: Pt; r: number; angle: number };
  feed: number;
  radius: number;
  /** Centre of the bend arc and the contact angle on the bottom rolls (rad). */
  centre: Pt;
  theta0: number;
}

export function rollBendFrame(halfSpan: number, Rload: number, Rfinal: number, tPx: number, progress: number): RollBendFrame {
  const at = rollBendTimeline.at(progress);
  const rB = 34;
  const rT = 38;
  const yB = 182; // bottom-roll centres
  const yC = yB - rB - tPx / 2; // plate centreline when it lies flat on the bottom rolls
  // a radius below the half span cannot be rolled with this roll set: draw it larger (flagged in the caption)
  const R0 = Math.max(Rload, halfSpan * 1.6);
  const setU = rollBendTimeline.e(progress, 'set');
  const relax = rollBendTimeline.e(progress, 'unload');
  // curvature: 0 → 1/R during set-up, → 1/R_f after unloading (springback)
  const kappaSet = setU / R0;
  const kappa = lerp(kappaSet, Number.isFinite(Rfinal) && Rfinal > 0 ? 1 / Math.max(Rfinal * (R0 / Math.max(Rload, 1e-9)), R0) : 0, relax);
  const feedLen = 2.2 * halfSpan;
  const feed = rollBendTimeline.u(progress, 'feed') * feedLen;
  // shape in arc-length coordinate s (s = 0 at the left bottom-roll contact, increasing to the right):
  // straight tail for s < 0; arc through the three contacts for 0 ≤ s; the rolled part keeps the arc.
  const R = kappa > 1e-9 ? 1 / kappa : Infinity;
  // the plate touches the bottom rolls from inside the arc: centre distance = R + t/2 + r_B
  const Rd = R + tPx / 2 + rB;
  const theta0 = Number.isFinite(R) ? Math.asin(Math.min(1, halfSpan / Rd)) : 0;
  const centre = { x: cx, y: Number.isFinite(R) ? yB - Rd * Math.cos(theta0) : 0 };
  const entry = { x: Number.isFinite(R) ? cx - R * Math.sin(theta0) : cx - halfSpan, y: Number.isFinite(R) ? centre.y + R * Math.cos(theta0) : yC };
  // Only material that has passed the top roll is curved: the incoming tail and the original
  // head (beyond the right roll before feeding started) stay straight and tangent.
  const sExit = 2 * R * theta0;
  const sEnd = sExit + feed;
  const onCircle = (s: number): Pt => {
    const a = Math.PI / 2 + theta0 - s / R; // angle on the circle (SVG convention)
    return { x: centre.x + R * Math.cos(a), y: centre.y + R * Math.sin(a) };
  };
  const pointAt = (s: number): Pt => {
    if (!Number.isFinite(R)) return { x: cx - halfSpan + s, y: yC };
    if (s <= 0) return { x: entry.x + s * Math.cos(theta0), y: entry.y + s * Math.sin(theta0) };
    if (s <= sEnd) return onCircle(s);
    const a = Math.PI / 2 + theta0 - sEnd / R;
    const e = onCircle(sEnd);
    return { x: e.x + (s - sEnd) * Math.sin(a), y: e.y - (s - sEnd) * Math.cos(a) };
  };
  const plateLen = 560;
  const sTail = -halfSpan * 1.2 + feed - 120;
  const plate: Pt[] = [];
  for (let i = 0; i <= 80; i++) plate.push(pointAt(sTail + (plateLen * i) / 80));
  const ticks: Pt[] = [];
  for (let k = 0; k * 28 <= plateLen; k++) ticks.push(pointAt(sTail + k * 28));
  const sag = Number.isFinite(R) ? centre.y + R - yC : 0;
  const approach = 18 * (1 - rollBendTimeline.e(progress, 'approach'));
  const lift = relax * (sag + 10);
  const topY = yC + sag - tPx / 2 - rT - approach - lift;
  // rolls turn with the plate (no slip): surface travel = feed
  const bottomAngle = ((feed / rB) * 180) / Math.PI; // top of a bottom roll moves +x ⇒ clockwise
  const topAngle = (-(feed / rT) * 180) / Math.PI; // bottom of the top roll moves +x ⇒ counter-clockwise
  return {
    phase: at.name,
    plate,
    ticks,
    bottomRolls: [-1, 1].map((sx) => ({ c: { x: cx + sx * halfSpan, y: yB }, r: rB, angle: bottomAngle })),
    topRoll: { c: { x: cx, y: topY }, r: rT, angle: topAngle },
    feed,
    radius: R,
    centre,
    theta0,
  };
}

// ───────────────────────────── stretch forming ─────────────────────────────

export interface StretchFrame {
  sheet: Pt[];
  block: Pt[];
  blockBase: number;
  lengthRatio: number;
  thicknessPx: number;
  schematic: boolean;
}

const JAW_L = 133;
const JAW_R = 587;
const Y_SHEET = 136;

function stretchPath(formHalfW: number, hApex: number, tPx: number, lift: number): Pt[] {
  const yBase = Y_SHEET + tPx / 2 + hApex - lift;
  const surf = offsetPath(sampleQuad({ x: cx - formHalfW, y: yBase }, { x: cx, y: yBase - 2 * hApex }, { x: cx + formHalfW, y: yBase }, 60), tPx / 2);
  const jawL = { x: JAW_L, y: Y_SHEET };
  // tangent point: the jaw→curve line just grazes the (offset) block surface
  let iT = 30;
  for (let i = 1; i <= 30; i++) {
    const q = surf[i];
    const slopeLine = (q.y - jawL.y) / (q.x - jawL.x);
    const slopeCurve = (surf[i + 1].y - surf[i - 1].y) / (surf[i + 1].x - surf[i - 1].x);
    if (slopeLine <= slopeCurve) {
      iT = i;
      break;
    }
  }
  if (surf[30].y >= Y_SHEET) return [jawL, { x: JAW_R, y: Y_SHEET }]; // block below the sheet: straight
  const wrapped = surf.slice(iT, 61 - iT);
  return [jawL, ...wrapped, { x: JAW_R, y: Y_SHEET }];
}

/** The form block rises at a steady speed; the first stretch is small, since the length grows with the square of the rise. */
export const stretchShare = (progress: number) => progress ** 2;

export function stretchFrame(wS: number, l0: number, l1: number, tPx: number, progress: number): StretchFrame {
  const formHalfW = clamp(110 + Math.sqrt(wS) * 1.2, 120, 170);
  const hApex = 45;
  const L0 = JAW_R - JAW_L;
  const ratio = 1 + stretchShare(progress) * (l1 / l0 - 1);
  const target = L0 * ratio;
  const len = (lift: number) => polylineLength(stretchPath(formHalfW, hApex, tPx, lift));
  const liftMax = 118;
  let lift = 0;
  let schematic = false;
  if (target > L0 + 1e-6) {
    if (len(liftMax) < target) {
      lift = liftMax;
      schematic = true;
    } else lift = bisect((x) => len(x) - target, 0, liftMax);
  }
  const yBase = Y_SHEET + tPx / 2 + hApex - lift;
  const sheet = stretchPath(formHalfW, hApex, tPx, lift);
  const block = [...sampleQuad({ x: cx - formHalfW, y: yBase }, { x: cx, y: yBase - 2 * hApex }, { x: cx + formHalfW, y: yBase }, 40)];
  const lengthRatio = polylineLength(sheet) / L0;
  return { sheet, block, blockBase: yBase, lengthRatio, thicknessPx: tPx / lengthRatio, schematic };
}

// ───────────────────────────── hydroforming ─────────────────────────────

export const hydroTimeline = timeline([
  { name: 'clamp', share: 0.12, ease: EASE.inOut },
  { name: 'pressurise', share: 0.88, ease: EASE.inOut },
] as const);

/** Depth of the (schematic) spherical cavity over its radius. */
export const HYDRO_DEPTH = 0.42;

/** Radius of the sphere through a rim of radius a with rise h. */
export const capRadius = (a: number, h: number) => (h > 1e-9 ? (a * a + h * h) / (2 * h) : Infinity);

/**
 * Clamped round blank bulged by fluid pressure into a spherical cavity of radius a: the dome is a spherical
 * cap; its mean thickness follows from constant volume, t = t₀·πa²/π(a² + h²).
 */
export function hydroFrame(a: number, tPx: number, progress: number) {
  const ySheet = 150; // die face
  const u = hydroTimeline.e(progress, 'pressurise');
  const hCav = a * HYDRO_DEPTH;
  // the sheet centreline ends half a (thinned) thickness above the cavity bottom
  const tEnd = tPx / (1 + HYDRO_DEPTH ** 2);
  const h = (hCav - tEnd / 2 + tPx / 2) * u;
  const R = capRadius(a, h);
  const y = ySheet - tPx / 2;
  const half = Number.isFinite(R) ? Math.asin(Math.min(1, a / R)) : 0;
  const dome = h > 0.05 ? arcPts(cx, y + h - R, R, Math.PI / 2 + half, Math.PI / 2 - half, 40) : [{ x: cx - a, y }, { x: cx + a, y }];
  const areaRatio = 1 + (h / a) ** 2;
  return { phase: hydroTimeline.at(progress).name, u, lift: 16 * (1 - hydroTimeline.e(progress, 'clamp')), ySheet, dome, h, hCav, R, thicknessPx: tPx / areaRatio, areaRatio };
}

// ───────────────────────────── shear spinning ─────────────────────────────

export interface SpinScene {
  s: number;
  rb: number;
  r0: number;
  xTip: number;
  xBase: number;
  alpha: number;
  tPx: number;
  tWallPx: number;
}

export function spinScene(Db: number, Dp: number, alphaDeg: number, t: number): SpinScene {
  const rbMm = Db / 2;
  const r0Mm = Math.min(Dp / 2, rbMm * 0.8);
  const alpha = alphaDeg * DEG;
  const Lc = (rbMm - r0Mm) / Math.tan(alpha);
  const s = Math.min(100 / rbMm, 190 / Math.max(Lc, 1e-6), 3);
  const tPx = clamp(t * s, 7, 12);
  return { s, rb: rbMm * s, r0: r0Mm * s, xTip: 365, xBase: 365 - Lc * s, alpha, tPx, tWallPx: Math.max(3.5, tPx * Math.sin(alpha)) };
}

/** Mandrel radius at x (cone from the tip to the base, cylinder beyond). */
export const mandrelR = (sc: SpinScene, x: number) => (x >= sc.xTip ? sc.r0 : x <= sc.xBase ? sc.rb : sc.r0 + (sc.xTip - x) * Math.tan(sc.alpha));

export interface SpinFrame {
  xFront: number;
  rFront: number;
  /** Upper-half wall (centreline, from the tip to the front) and the flat flange beyond it. */
  wall: Pt[];
  flange: Pt[];
  roller: Pt;
  rollerR: number;
  revs: number;
}

export function spinFrame(sc: SpinScene, progress: number, cy = 118): SpinFrame {
  const xFront = lerp(sc.xTip, sc.xBase, progress);
  const rFront = mandrelR(sc, xFront);
  const n = { x: Math.sin(sc.alpha), y: -Math.cos(sc.alpha) }; // outward normal of the cone (upper half)
  const wall: Pt[] = [];
  for (let i = 0; i <= 20; i++) {
    const x = lerp(sc.xTip, xFront, i / 20);
    const r = mandrelR(sc, x);
    wall.push({ x: x + n.x * (sc.tWallPx / 2), y: cy - r + n.y * (sc.tWallPx / 2) });
  }
  const rollerR = 11;
  const front = { x: xFront + n.x * sc.tWallPx, y: cy - rFront + n.y * sc.tWallPx };
  const roller = { x: front.x + n.x * rollerR, y: front.y + n.y * rollerR };
  // shear spinning keeps every radius: the unformed rim stays a flat disc, carried along with the front
  const xFl = roller.x - rollerR - sc.tPx / 2 - 0.5;
  const flange: Pt[] = [wall[wall.length - 1], { x: xFl, y: roller.y }, { x: xFl, y: cy - sc.rb }];
  return { xFront, rFront, wall, flange, roller, rollerR, revs: 6 };
}

// ───────────────────────────── deep drawing ─────────────────────────────

export const drawTimeline = timeline([
  { name: 'clamp', share: 0.1, ease: EASE.inOut },
  { name: 'draw', share: 0.9 },
] as const);

export interface DeepScene {
  s: number;
  punchW: number;
  tPx: number;
  Hcup: number;
  tears: boolean;
  hTear: number;
}

/** `ldr` = limiting drawing ratio (tearing above it); `tearAt` = fraction of the stroke where the wall tears. */
export function deepScene(Db: number, Dp: number, t: number, ldr = 2.0, tearAt = 0.35): DeepScene {
  const Hcup = (Db * Db - Dp * Dp) / (4 * Dp);
  const s = Math.min(250 / Dp, 150 / Math.max(Hcup, 1e-6), 440 / Db, 40 / t);
  const tears = Db / Dp > ldr;
  return { s, punchW: Dp * s, tPx: clamp(t * s, 3, 14), Hcup, tears, hTear: tears ? tearAt * Hcup : Hcup };
}

export interface DeepFrame {
  phase: string;
  /** Punch travel into the die (mm) and cup depth actually drawn (mm). */
  travel: number;
  depth: number;
  /** Current blank (flange) outer diameter (mm). */
  D: number;
  holderDrop: number;
  torn: boolean;
}

export function deepFrame(sc: DeepScene, Db: number, Dp: number, progress: number): DeepFrame {
  const at = drawTimeline.at(progress);
  const travel = drawTimeline.u(progress, 'draw') * sc.Hcup;
  const depth = Math.min(travel, sc.hTear);
  // surface-area constancy: πDb²/4 = πDp²/4 + πDp·h + π(D² − Dp²)/4
  const D = Math.sqrt(Math.max(Dp * Dp, Db * Db - 4 * Dp * depth));
  return { phase: at.name, travel, depth, D, holderDrop: 14 * (1 - drawTimeline.e(progress, 'clamp')), torn: sc.tears && travel > sc.hTear + 1e-9 };
}

// ─────────────── punch pushing a sheet into a die (U-die, bead) ───────────────

/**
 * Wall angle θ (from the horizontal, 0…90°) of the straight sheet segment between a die corner
 * (centre D, centreline radius ρ₁, sheet above it) and a punch corner (centre P, to the right of D and
 * centreline radius ρ₂, sheet below it) — left half of a symmetric tool. Internal tangent of the two
 * centreline circles: n·(P − D) = ρ₁ + ρ₂ with n = (sin θ, −cos θ); the smaller root is the loading path.
 */
export function wallAngle(D: Pt, rho1: number, P: Pt, rho2: number): number {
  const dx = P.x - D.x;
  const dy = P.y - D.y;
  const R = Math.hypot(dx, dy);
  const s = clamp((rho1 + rho2) / Math.max(R, 1e-9), -1, 1);
  return clamp(Math.atan2(dy, dx) + Math.asin(s), 0, Math.PI / 2);
}

/** Walk a polyline from its first point and cut it at arc length `len` (extends the last segment if short). */
export function cutAtLength(pts: readonly Pt[], len: number): Pt[] {
  const out: Pt[] = [pts[0]];
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const seg = Math.hypot(b.x - a.x, b.y - a.y);
    if (acc + seg >= len) {
      const u = seg > 0 ? (len - acc) / seg : 0;
      out.push({ x: lerp(a.x, b.x, u), y: lerp(a.y, b.y, u) });
      return out;
    }
    acc += seg;
    out.push(b);
  }
  const a = pts[pts.length - 2] ?? pts[0];
  const b = pts[pts.length - 1];
  const seg = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  out[out.length - 1] = { x: b.x + ((b.x - a.x) / seg) * (len - acc), y: b.y + ((b.y - a.y) / seg) * (len - acc) };
  return out;
}

/**
 * Left half of a sheet centreline from the symmetry line outward: bottom flat under the punch,
 * punch-corner arc (θ), straight wall, die-corner arc (θ back to horizontal) and the flat on the die.
 */
function halfPath(xMid: number, P: Pt, rho2: number, D: Pt, rho1: number, theta: number, flatLen: number): Pt[] {
  const pts: Pt[] = [{ x: xMid, y: P.y + rho2 }];
  pts.push(...arcPts(P.x, P.y, rho2, Math.PI / 2, Math.PI / 2 + theta, 12));
  pts.push(...arcPts(D.x, D.y, rho1, theta - Math.PI / 2, -Math.PI / 2, 10));
  pts.push({ x: D.x - flatLen, y: D.y - rho1 });
  return pts;
}

const mirrorX = (pts: readonly Pt[], x0: number) => pts.map((q) => ({ x: 2 * x0 - q.x, y: q.y }));

/** Full symmetric centreline from a left half that starts on the symmetry line. */
export function fullFromHalf(left: readonly Pt[], x0: number): Pt[] {
  return [...[...left].reverse(), ...mirrorX(left, x0).slice(1)];
}

// ───────────────────────────── U-die (channel) bending ─────────────────────────────

export const uTimeline = timeline([
  { name: 'approach', share: 0.1, ease: EASE.inOut },
  { name: 'bend', share: 0.6 },
  { name: 'eject', share: 0.15, ease: EASE.inOut },
  { name: 'spring', share: 0.15, ease: EASE.inOut },
] as const);

export interface UScene {
  /** Punch width, clearance (= t), punch-corner and die-corner radii, leg length (px). */
  wp: number;
  c: number;
  rp: number;
  rd: number;
  tPx: number;
  leg: number;
  y0: number;
  half: number;
  sEnd: number;
  /** Springback angle per bend (rad). */
  dAlpha: number;
  /** px per mm when opening, radius and thickness share one scale. */
  k?: number;
}

export function uScene(Wdie: number, Ri: number, t: number, tPx: number, dAlphaDeg: number): UScene {
  // die opening, punch corner and thickness share one scale when the punch can be built that way
  const k = 170 / Math.max(Wdie, 1e-9);
  const trueScale = t * k >= 4 && t * k <= 24 && Ri <= (Wdie - 2 * t) / 2 - 0.02 * Wdie && Ri * k >= 1;
  const tp = trueScale ? t * k : tPx;
  const wp = trueScale ? 170 - 2 * tp : clamp(70 + Math.sqrt(Wdie) * 12, 90, 170);
  const rp = trueScale ? Ri * k : clamp((Ri / Math.max(t, 1e-6)) * tp, 3, 0.4 * wp);
  const rd = Math.max(4, tp * 0.6);
  const c = tp;
  const leg = 44 + rp * 0.57;
  const y0 = 104;
  const half = wp / 2 + c + rd + leg;
  // legs fully inside the die: bottom flat + punch arc + vertical wall = half (+ a little over-travel)
  const rho2 = rp + tp / 2;
  const sEnd = half - (wp / 2 - rp) - (rho2 * Math.PI) / 2 + rd + tp + rp + 4;
  return { wp, c, rp, rd, tPx: tp, leg, y0, half, sEnd, dAlpha: clamp(dAlphaDeg, 0, 60) * DEG, k: trueScale ? k : undefined };
}

export interface UFrame {
  phase: string;
  /** Punch bottom face y and the sheet centreline. */
  yPunch: number;
  sheet: Pt[];
  theta: number;
  /** Pressure pad top (under the sheet). */
  yPad: number;
  lift: number;
}

export function uFrame(sc: UScene, progress: number): UFrame {
  const at = uTimeline.at(progress);
  const { wp, c, rp, rd, tPx, y0 } = sc;
  const s = at.name === 'approach' ? -24 * (1 - at.e) : at.name === 'bend' ? at.u * sc.sEnd : sc.sEnd;
  const yP = y0 - tPx + Math.max(0, s);
  const P = { x: cx - wp / 2 + rp, y: yP - rp };
  const D = { x: cx - wp / 2 - c - rd, y: y0 + rd };
  const rho1 = rd + tPx / 2;
  const rho2 = rp + tPx / 2;
  const theta = wallAngle(D, rho1, P, rho2);
  let left = cutAtLength(halfPath(cx, P, rho2, D, rho1, theta, 400), sc.half);
  const lift = (sc.sEnd + 18) * uTimeline.e(progress, 'eject');
  const open = sc.dAlpha * uTimeline.e(progress, 'spring');
  if (at.name === 'eject' || at.name === 'spring') {
    // the part leaves the die with the pad; once free, each 90° bend opens by Δα
    const th = Math.PI / 2 - open;
    const rho = (rho2 * (Math.PI / 2)) / th; // the arc length of the bend stays, its radius grows
    const ring = [{ x: cx, y: P.y + rho2 }, ...arcPts(P.x, P.y + rho2 - rho, rho, Math.PI / 2, Math.PI / 2 + th, 16)];
    const end = ring[ring.length - 1];
    // the leg goes on along the tangent at the end of the bend: straight up at 90°, leaning out once it springs back
    ring.push({ x: end.x - Math.cos(th) * 400, y: end.y - Math.sin(th) * 400 });
    left = cutAtLength(ring, sc.half).map((q) => ({ x: q.x, y: q.y - lift }));
  }
  return {
    phase: at.name,
    yPunch: at.name === 'eject' || at.name === 'spring' ? yP - lift - 30 * uTimeline.e(progress, 'eject') : y0 - tPx + s,
    sheet: fullFromHalf(left, cx),
    theta: at.name === 'eject' || at.name === 'spring' ? Math.PI / 2 - open : theta,
    yPad: yP + tPx - lift,
    lift,
  };
}

// ───────────────────────────── bead forming ─────────────────────────────

export const beadTimeline = timeline([
  { name: 'approach', share: 0.1, ease: EASE.inOut },
  { name: 'form', share: 0.6 },
  { name: 'unload', share: 0.3, ease: EASE.inOut },
] as const);

export interface BeadScene {
  s: number;
  Rg: number;
  re: number;
  tPx: number;
  rp: number;
  y0: number;
  half: number;
  /** Springback factor K_s = α_f/α_i = ρ_i/ρ_f. */
  Ks: number;
  schematic: boolean;
}

/** Bead die: groove of radius D/2 (sheet outer surface) below rounded edges of radius r_e. */
export function beadScene(Dcav: number, t: number, Ks: number): BeadScene {
  const s = clamp(58 / (Dcav / 2), 0.2, 12);
  const Rg = (Dcav / 2) * s;
  const raw = t * s;
  const tPx = clamp(raw, 3, 0.45 * Rg);
  const re = 3;
  return { s, Rg, re, tPx, rp: Rg - tPx, y0: 112, half: 250, Ks: clamp(Ks, 0.05, 1), schematic: Math.abs(tPx - raw) > 0.25 };
}

export interface BeadFrame {
  phase: string;
  sheet: Pt[];
  nose: Pt;
  theta: number;
  /** Bead centreline radius now (px). */
  rho: number;
}

export function beadFrame(sc: BeadScene, progress: number): BeadFrame {
  const at = beadTimeline.at(progress);
  const { Rg, re, tPx, rp, y0 } = sc;
  const yc0 = y0 - tPx - rp; // nose just touches the sheet
  const yc1 = y0 + re; // nose fully down: sheet wraps the groove
  const rho1 = re + tPx / 2;
  const rho2 = rp + tPx / 2;
  const D = { x: cx - Rg - re, y: y0 + re };
  if (at.name !== 'unload') {
    const yc = at.name === 'approach' ? yc0 - 30 * (1 - at.e) : lerp(yc0, yc1, at.u);
    const P = { x: cx, y: Math.max(yc, yc0) };
    const theta = wallAngle(D, rho1, P, rho2);
    const left = cutAtLength(halfPath(cx, P, rho2, D, rho1, theta, 500), sc.half);
    return { phase: at.name, sheet: fullFromHalf(left, cx), nose: { x: cx, y: yc }, theta, rho: rho2 };
  }
  // released: the bead opens (α_f = K_s α_i) at constant neutral-axis length, radius ρ_i → ρ_i/K_s
  const th = lerp(Math.PI / 2, (sc.Ks * Math.PI) / 2, at.e);
  const rho = (rho2 * (Math.PI / 2)) / th;
  const c = { x: cx, y: 0 };
  const pts: Pt[] = [{ x: cx, y: rho }, ...arcPts(c.x, c.y, rho, Math.PI / 2, Math.PI / 2 + th, 14)];
  const e = pts[pts.length - 1];
  // corner arc back to horizontal, centre below-left of the sheet (as over the die edge when loaded)
  const cc = { x: e.x - rho1 * Math.sin(th), y: e.y + rho1 * Math.cos(th) };
  pts.push(...arcPts(cc.x, cc.y, rho1, th - Math.PI / 2, -Math.PI / 2, 10).slice(1));
  const last = pts[pts.length - 1];
  pts.push({ x: last.x - 500, y: last.y });
  const left = cutAtLength(pts, sc.half);
  const dy = y0 - tPx / 2 - left[left.length - 1].y; // flats rest on the die
  const moved = left.map((q) => ({ x: q.x, y: q.y + dy }));
  return { phase: at.name, sheet: fullFromHalf(moved, cx), nose: { x: cx, y: yc1 - 70 * at.e }, theta: th, rho };
}

// ───────────────────────────── straight-blade (guillotine) shearing ─────────────────────────────

export interface GuillotineFrame {
  xL: number;
  xR: number;
  yTop: number;
  tPx: number;
  /** Blade edge height at x. */
  edgeY: (x: number) => number;
  /** Penetration of the blade into the sheet at x (0…t). */
  pen: (x: number) => number;
  /** Extent of the zone being sheared right now (px). */
  contact: [number, number] | null;
  slope: number;
}

/**
 * Side view of a squaring shear. The blade is drawn at its true angle α; the sheet thickness is drawn
 * enlarged, so the zone being sheared (t/tan α) is enlarged by the same factor.
 */
export function guillotineFrame(lambdaDeg: number, t: number, progress: number): GuillotineFrame {
  const xL = 130;
  const xR = 590;
  const span = xR - xL;
  const tPx = clamp(8 + Math.sqrt(t) * 3, 9, 20);
  const yTop = 118;
  const slope = Math.tan(clamp(lambdaDeg, 0, 45) * DEG);
  // low end of the edge (at x = xL) travels from 12 px above the sheet until the far end has cut through
  const yStart = yTop - 12;
  const yEnd = yTop + tPx + 4 + slope * span;
  const yLow = lerp(yStart, yEnd, clamp(progress, 0, 1));
  const edgeY = (x: number) => yLow - slope * (x - xL);
  const pen = (x: number) => clamp(edgeY(x) - yTop, 0, tPx);
  let contact: [number, number] | null = null;
  if (slope > 1e-9) {
    // zone with 0 < penetration < t: between edge = yTop + t and edge = yTop
    const a = clamp(xL + (yLow - yTop - tPx) / slope, xL, xR);
    const b = clamp(xL + (yLow - yTop) / slope, xL, xR);
    if (b - a > 1e-6) contact = [a, b];
  } else if (yLow > yTop && yLow < yTop + tPx) contact = [xL, xR];
  return { xL, xR, yTop, tPx, edgeY, pen, contact, slope };
}

// ───────────────────────────── blank layout (nesting) ─────────────────────────────

export interface NestLayout {
  /** Pitch along the strip, strip width, row spacing (mm). */
  p: number;
  W: number;
  h: number;
  rows: number;
  scrap: number;
  utilisation: number;
}

/** n rows of round blanks: pitch p = D + s; staggered rows sit h = p·sin 60° apart (in-line: h = p). */
export function nestLayout(D: number, s: number, e: number, rows: number, staggered: boolean): NestLayout {
  const n = Math.max(1, Math.round(rows));
  const p = D + s;
  const h = n > 1 ? (staggered ? p * Math.sin(60 * DEG) : p) : 0;
  const W = 2 * e + D + (n - 1) * h;
  const util = (n * Math.PI * D * D) / 4 / (p * W);
  return { p, W, h, rows: n, scrap: (1 - util) * 100, utilisation: util * 100 };
}

export const NEST_STROKES = 6;

export interface NestFrame {
  /** Strip advance so far (mm). */
  advance: number;
  /** Strokes completed (holes punched), punch down fraction now. */
  punched: number;
  punchDown: number;
}

/** Each cycle: punch (first half) then feed one pitch (second half). */
export function nestFrame(L: NestLayout, progress: number): NestFrame {
  const x = clamp(progress, 0, 1) * NEST_STROKES;
  const i = Math.min(NEST_STROKES - 1, Math.floor(x));
  const u = clamp(x - i, 0, 1);
  const punchU = clamp(u / 0.5, 0, 1);
  const feedU = clamp((u - 0.5) / 0.5, 0, 1);
  const punchDown = Math.sin(Math.PI * punchU);
  return { advance: (i + EASE.inOut(feedU)) * L.p, punched: i + (punchU >= 0.5 ? 1 : 0), punchDown };
}

// ───────────────────────────── ironing ─────────────────────────────

export interface IronScene {
  k: number;
  rPunch: number;
  t0Px: number;
  t1Px: number;
  H0: number;
  H1: number;
  A0: number;
  A1: number;
  xRing: number;
  schematic: boolean;
}

/** Cup wall (tube) areas: A = π(D_p + t)t. Ironed height from wall-volume constancy. */
export function ironScene(Dp: number, t0: number, t1: number, H0: number): IronScene {
  const A0 = Math.PI * (Dp + t0) * t0;
  const A1 = Math.PI * (Dp + t1) * t1;
  const H1 = (H0 * A0) / A1;
  const k = Math.min(120 / (Dp + 2 * t0), 520 / (H0 + H1 + 0.3 * Dp), 6);
  const raw = t0 * k;
  const t0Px = Math.max(raw, 6);
  const t1Px = (t0Px * t1) / t0;
  // centre the whole stroke (rim at the start … cup bottom at the end) in the view
  return { k, rPunch: (Dp / 2) * k, t0Px, t1Px, H0, H1, A0, A1, xRing: 360 + ((H0 - H1) * k - t0Px) / 2, schematic: raw < 5.5 };
}

export interface IronFrame {
  /** Punch nose x (cup bottom inner face); thick wall rim x; mm already ironed. */
  xNose: number;
  xRim: number;
  ironedMm: number;
  thickMm: number;
}

export function ironFrame(sc: IronScene, progress: number): IronFrame {
  // thin wall moves with the punch; thick wall is fed at v·A1/A0 (volume constancy)
  const ironedMm = clamp(progress, 0, 1) * sc.H1;
  const thickMm = Math.max(0, sc.H0 - (ironedMm * sc.A1) / sc.A0);
  return { xNose: sc.xRing + ironedMm * sc.k, xRim: sc.xRing - thickMm * sc.k, ironedMm, thickMm };
}

// ───────────────────────────── drawn cup with corner radii ─────────────────────────────

export interface CupTool {
  /** Punch radius, its corner radius, die opening radius, die corner radius, thickness, blank radius (mm). */
  rp: number;
  rc: number;
  rDie: number;
  Rd: number;
  t: number;
  r0: number;
}

/** Tool set for a cup: clearance 1.1 t, punch corner about 4 t (limited by the punch). */
export function cupTool(Db: number, Dp: number, t: number, Rd: number): CupTool {
  const rp = Dp / 2;
  return { rp, rc: clamp(Math.max(4 * t, 0.6 * Rd), 0, 0.3 * rp), rDie: rp + 1.1 * t, Rd: Math.max(Rd, 0.3 * t), t, r0: Db / 2 };
}

export interface CupProfile {
  /** Centreline from the axis to the rim: x = radius (≥ 0), y down from the die face (mm). */
  pts: Pt[];
  /** Radius that each point had on the flat blank (surface area is constant, no thinning). */
  from: number[];
  /** Wall angle from the horizontal (rad) and the lower face of the punch (mm below the die face). */
  theta: number;
  yPunch: number;
  /** Outer diameter of the part now. */
  D: number;
  /** True while a flat flange is left on the die face. */
  flange: boolean;
  /** Radius of the sheet where it enters the die corner, on the flat blank. */
  rEnter: number;
}

/** Section of the cup after the punch travel (mm), from surface-area constancy with the real corner radii. */
export function cupProfile(c: CupTool, travel: number): CupProfile {
  const rho1 = c.Rd + c.t / 2;
  const rho2 = c.rc + c.t / 2;
  const yPunch = travel - c.t;
  const D = { x: -(c.rDie + c.Rd), y: c.Rd };
  const P = { x: -(c.rp - c.rc), y: yPunch - c.rc };
  const theta = travel <= 0 ? 0 : wallAngle(D, rho1, P, rho2);
  const path = halfPath(0, P, rho2, D, rho1, theta, 1).map((q) => ({ x: -q.x, y: q.y }));
  const iEnter = path.length - 2; // end of the die-corner arc
  path[path.length - 1] = { x: Math.max(path[iEnter].x, c.r0) + 1, y: path[iEnter].y };
  // refine the long straight pieces so that the strain varies smoothly along them
  const fine: Pt[] = [path[0]];
  const enterIdx: number[] = [];
  for (let i = 1; i < path.length; i++) {
    const n = i === 1 ? 8 : i === path.length - 1 ? 24 : Math.max(1, Math.ceil(Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y) / (c.r0 / 14)));
    for (let j = 1; j <= n; j++) fine.push({ x: lerp(path[i - 1].x, path[i].x, j / n), y: lerp(path[i - 1].y, path[i].y, j / n) });
    if (i === iEnter) enterIdx.push(fine.length - 1);
  }
  const total = c.r0 * c.r0;
  const pts: Pt[] = [fine[0]];
  const from: number[] = [0];
  let acc = 0; // swept area / π
  let rEnter = c.r0;
  let flange = false;
  for (let i = 1; i < fine.length; i++) {
    const a = fine[i - 1];
    const b = fine[i];
    const L = Math.hypot(b.x - a.x, b.y - a.y);
    const dA = (a.x + b.x) * L;
    if (acc + dA >= total) {
      // A(u) = 2 a L u + (b − a) L u²
      const u = L > 0 ? bisect((q) => acc + 2 * a.x * L * q + (b.x - a.x) * L * q * q - total, 0, 1) : 0;
      pts.push({ x: lerp(a.x, b.x, u), y: lerp(a.y, b.y, u) });
      from.push(c.r0);
      break;
    }
    acc += dA;
    pts.push(b);
    from.push(Math.sqrt(acc));
    if (i === enterIdx[0]) {
      rEnter = Math.sqrt(acc);
      flange = true;
    }
  }
  return { pts, from, theta, yPunch, D: 2 * Math.max(...pts.map((q) => q.x)), flange, rEnter };
}

/** Punch travel at which the rim leaves the die corner, i.e. the cup is drawn (mm). */
export function cupStroke(c: CupTool): number {
  const rimOnWall = (h: number) => {
    const p = cupProfile(c, h);
    const rim = p.pts[p.pts.length - 1];
    return rim.y - c.Rd; // the rim has passed the end of the die corner
  };
  const hMax = (c.r0 * c.r0) / (2 * c.rp) + 4 * (c.Rd + c.rc + c.t);
  return bisect(rimOnWall, 0.01 * c.t, hMax, 1e-6);
}

/**
 * Relative punch force during the draw: radial drawing stress of the flange, σ_r ∝ ε̄ⁿ·ln(D/d), taken by the wall
 * at the angle θ. The caller scales the maximum to the solved F_max.
 */
export function cupForceShape(c: CupTool, n: number, travel: number): number {
  if (travel <= 0) return 0;
  const p = cupProfile(c, travel);
  const d = 2 * (c.rDie + c.Rd * 0.5);
  if (!p.flange) {
    // only the rim on the die corner is still bent and pulled over
    const rim = p.pts[p.pts.length - 1];
    return Math.max(0, 1 - rim.y / Math.max(c.Rd, 1e-9)) * 0.02;
  }
  const eRim = Math.log((2 * c.r0) / Math.max(p.D, 1e-9));
  const eIn = Math.log(p.rEnter / (c.rDie + c.Rd));
  const eps = 0.004 + Math.max(0, (eRim + Math.max(eIn, 0)) / 2);
  return Math.sin(p.theta) * Math.pow(eps, n) * Math.max(0.02, Math.log(Math.max(p.D, d) / d) + 0.04);
}

// ───────────────────────────── Erichsen cupping ─────────────────────────────

/** ISO 20482: ball Ø20, die bore Ø27 with a 0.75 mm edge (mm). */
export const ERICHSEN = { ball: 10, bore: 13.5, edge: 0.75, blank: 45 };

export interface ErichsenFrame {
  /** Centreline of the clamped specimen, mm, x from the axis, y up from the die face (full section). */
  sheet: Pt[];
  ballY: number;
  theta: number;
  /** Mean thickness over the dome relative to t₀ (constant volume, clamped flange). */
  thin: number;
}

/** Specimen of thickness t over the ball raised by h above the first contact. */
export function erichsenFrame(t: number, h: number): ErichsenFrame {
  const { ball, bore, edge, blank } = ERICHSEN;
  const rho1 = edge + t / 2;
  const rho2 = ball + t / 2;
  // y down here: the ball pushes "down" through the die; the view turns it upside down
  const D = { x: -(bore + edge), y: edge };
  const P = { x: 0, y: h - t - ball };
  const theta = h <= 0 ? 0 : wallAngle(D, rho1, P, rho2);
  const half = halfPath(0, P, rho2, D, rho1, theta, blank - bore - edge);
  const area = half.slice(0, -1).reduce((s, q, i) => (i === 0 ? 0 : s + (Math.abs(q.x) + Math.abs(half[i - 1].x)) * Math.hypot(q.x - half[i - 1].x, q.y - half[i - 1].y)), 0);
  const flat = half[half.length - 2].x ** 2;
  return { sheet: fullFromHalf(half, 0), ballY: P.y, theta, thin: Math.min(1, flat / Math.max(area, 1e-9)) };
}
