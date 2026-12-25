/**
 * Pure geometry of the forging animations (no React): one uniform mm→px scale per scene,
 * volume-conserving workpiece shapes, rigid dies that never pass through the part.
 */
import type { FrameProbe } from '../../core/types';
import { sampleQuad, type Pt } from '../../core/geometry2d';
import { barrelProfile, fitScale } from '../../core/kinematics';
import { bisect, clamp } from '../../core/numeric';
import { dieHalf, frontRadius, impression, impressionState, type Impression } from './impression';
import type { ForgingParams } from './index';

export const VIEW = { W: 720, H: 285, cx: 360, yAnvil: 228 };
const { cx, yAnvil } = VIEW;

export interface ForgingScene {
  k: number;
  /** Cavity radius (flashless: the part, closed: up to the flash), mm. */
  rc: number;
  /** Billet radius drawn (mm): D0/2, or from the die volume for flashless. */
  r0: number;
  /** Impression die: scales of the calculated flow. */
  im?: Impression;
  /** Distance of the press columns from the axis, px. */
  col: number;
  /** Final half-width of the part (px), for sizing the flat dies. */
  finalHalfPx: number;
  /** Piercing: billet and punch radius (mm). */
  rb: number;
  rp: number;
  /** Heading: top of the gripper (px). */
  yGrip: number;
}

export function forgingScene(p: ForgingParams): ForgingScene {
  const dS = p.h0 - p.hf;
  const rc = Math.sqrt(p.Aproj / Math.PI);
  let r0 = p.D0 / 2;
  let budgets: [number, number][] = [];
  let finalHalf = 0;
  let im: Impression | undefined;
  switch (p.mode) {
    case 'open_rect':
      finalHalf = (p.a0 / 2) * (p.h0 / p.hf);
      budgets = [
        [p.h0, 120],
        [finalHalf, 113],
      ];
      break;
    case 'heading':
      finalHalf = r0 * Math.sqrt(p.h0 / p.hf);
      budgets = [
        [p.h0, 95],
        [finalHalf * 1.15, 125],
      ];
      break;
    case 'piercing': {
      const rb = p.D0 / 2;
      const rp = (p.Dpunch ?? 0) / 2;
      const rim = p.h0 + (dS * rp * rp) / Math.max(1e-9, rb * rb - rp * rp);
      finalHalf = rb;
      budgets = [
        [rim + 4, 112],
        [rb, 80],
      ];
      break;
    }
    case 'closed':
      // round part with hub, web and rim; the projected area holds the flash
      im = impression(p.Aproj, p.hf);
      finalHalf = im.rBlock;
      budgets = [
        [p.h0, 118],
        [finalHalf, 100],
      ];
      break;
    case 'flashless':
      // flashless forging needs exactly the cavity volume
      r0 = rc * Math.sqrt(p.hf / p.h0);
      finalHalf = rc;
      budgets = [
        [p.h0, 92],
        [rc, 68],
      ];
      break;
    default:
      finalHalf = r0 * Math.sqrt(p.h0 / p.hf);
      budgets = [
        [p.h0, 120],
        [finalHalf, 113],
      ];
  }
  const k = fitScale(budgets, { max: 3 }).k;
  return {
    k,
    rc: im ? im.rRim : rc,
    r0,
    im,
    col: p.mode !== 'closed' && finalHalf * k > 88 ? 204 : 178,
    finalHalfPx: finalHalf * k,
    rb: p.D0 / 2,
    rp: (p.Dpunch ?? 0) / 2,
    yGrip: 160,
  };
}

export interface Shape {
  /** Closed outline of the workpiece (px), drawn as one polygon. */
  outline: Pt[];
  /** Right half-section for the volume probe (axisymmetric) or the full outline (plane strain). */
  probe: { pts: Pt[]; kind: 'plane' | 'revolve' };
}

/** Barrel between two flat faces (contact faces at yTop / yBot), optionally limited by a wall at rWall. */
function barrel(rHom: number, hPx: number, bulge: number, kind: 'axisym' | 'plane', yTop: number, rWall = Infinity): Shape {
  let b = bulge;
  let prof = barrelProfile(rHom, b, kind);
  if (prof.rMid > rWall) {
    // the bulge reaches the die wall: corners fill last
    b = bisect((bb) => barrelProfile(rHom, bb, kind).rMid - rWall, 0, Math.max(bulge, rWall));
    if (!Number.isFinite(b)) b = 0;
    prof = barrelProfile(rHom, b, kind);
  }
  const yBot = yTop + hPx;
  const yMid = (yTop + yBot) / 2;
  const right = sampleQuad({ x: cx + prof.rEnd, y: yTop }, { x: cx + prof.ctrl, y: yMid }, { x: cx + prof.rEnd, y: yBot }, 18);
  const left = right.map((q) => ({ x: 2 * cx - q.x, y: q.y })).reverse();
  const outline = [...right, ...left];
  const half = [{ x: cx, y: yTop }, ...right, { x: cx, y: yBot }];
  return { outline, probe: kind === 'plane' ? { pts: outline, kind: 'plane' } : { pts: half, kind: 'revolve' } };
}

const P2 = (x: number, y: number): Pt => ({ x, y });
const rect = (x0: number, y0: number, x1: number, y1: number): Pt[] => [
  { x: x0, y: y0 },
  { x: x1, y: y0 },
  { x: x1, y: y1 },
  { x: x0, y: y1 },
];

export interface ForgingFrame {
  part: Shape[];
  /** Lines scribed into the metal of the impression die. */
  grid?: Pt[][];
  upperDie: Pt[][];
  lowerDie: Pt[][];
  /** Top of the moving tool (where the ram / tup / pitman attaches), px. */
  toolTop: number;
  /** Where the tool meets the part (sparks), px. */
  contact: { y: number; half: number };
  /** Orbital: rocking die (local polygon, apex at origin) + placement. */
  orbital?: { die: Pt[]; at: Pt; tilt: number };
  /** Signed gaps between the tools and the part while in contact. */
  gaps: Record<string, number>;
  /** Largest radius of the metal once it has left the cavity as flash, mm. */
  flashRadiusMm?: number;
}

/** Cone angle of the orbital die face = constant lean of its axis. */
export const ORB_FACE_DEG = 6;
/** Chamfer of the piercing punch, px. */
export const PIERCE_NOSE = (rp: number) => Math.min(8, 0.4 * rp);
/** Direction in which the axis of the orbital die leans (rad): four turns over the stroke. The 2D section shows its x component. */
export const orbitAngle = (progress: number) => progress * Math.PI * 8;

export function forgingFrame(p: ForgingParams, sc: ForgingScene, hWork: number, liftMm: number, progress: number, inContact: boolean): ForgingFrame {
  const k = sc.k;
  const hPx = hWork * k;
  const lift = liftMm * k;
  const s = clamp((p.h0 - hWork) / Math.max(1e-9, p.h0 - p.hf), 0, 1);
  const yTop = yAnvil - hPx;
  const gaps: Record<string, number> = {};
  const flatDieHalf = sc.finalHalfPx + 15;

  if (p.mode === 'open_cyl' || p.mode === 'open_rect' || p.mode === 'orbital') {
    const plane = p.mode === 'open_rect';
    const r0px = (plane ? p.a0 / 2 : p.D0 / 2) * k;
    const rHom = plane ? r0px * (p.h0 / hWork) : r0px * Math.sqrt(p.h0 / hWork);
    const bulge = clamp(p.mu * s * rHom * Math.min(1.5, rHom / Math.max(1, hPx)) * 0.6, 0, 0.3 * rHom) * (p.mode === 'orbital' ? 0.5 : 1);
    const part = barrel(rHom, hPx, bulge, plane ? 'plane' : 'axisym', yTop);
    const lower = [rect(cx - flatDieHalf, yAnvil, cx + flatDieHalf, yAnvil + 22)];
    if (p.mode === 'orbital') {
      const dieHalf = Math.max(80, rHom + 30);
      const g = Math.tan((ORB_FACE_DEG * Math.PI) / 180);
      const die = [
        { x: -dieHalf, y: -40 },
        { x: dieHalf, y: -40 },
        { x: dieHalf, y: -dieHalf * g },
        { x: 0, y: 0 },
        { x: -dieHalf, y: -dieHalf * g },
      ];
      const tilt = Math.sin(orbitAngle(progress)) * ORB_FACE_DEG;
      if (inContact) gaps.orbitalApex = 0;
      return {
        part: [part],
        upperDie: [],
        lowerDie: lower,
        toolTop: yTop - lift - 40,
        contact: { y: yTop, half: rHom },
        orbital: { die, at: { x: cx, y: yTop - lift }, tilt },
        gaps,
      };
    }
    if (inContact) gaps.upperDie = 0;
    return {
      part: [part],
      upperDie: [rect(cx - flatDieHalf, yTop - lift - 22, cx + flatDieHalf, yTop - lift)],
      lowerDie: lower,
      toolTop: yTop - lift - 22,
      contact: { y: yTop, half: barrelProfile(rHom, 0, plane ? 'plane' : 'axisym').rEnd },
      gaps,
    };
  }

  if (p.mode === 'heading') {
    const rs = (p.D0 / 2) * k;
    const yG = sc.yGrip;
    const rHom = rs * Math.sqrt(p.h0 / hWork);
    const bulge = clamp(p.mu * s * rHom * Math.min(1.5, rHom / Math.max(1, hPx)) * 0.6, 0, 0.3 * rHom);
    const head = barrel(rHom, hPx, bulge, 'axisym', yG - hPx);
    const shank: Shape = { outline: rect(cx - rs, yG, cx + rs, 258), probe: { pts: rect(cx, yG, cx + rs, 258), kind: 'revolve' } };
    const punchHalf = Math.max(85, sc.finalHalfPx + 16);
    if (inContact) gaps.punch = 0;
    return {
      part: [shank, head],
      upperDie: [rect(cx - punchHalf, yG - hPx - lift - 24, cx + punchHalf, yG - hPx - lift)],
      lowerDie: [rect(cx - rs - 78, yG, cx - rs, 258), rect(cx + rs, yG, cx + rs + 78, 258)],
      toolTop: yG - hPx - lift - 24,
      contact: { y: yG - hPx, half: rHom },
      gaps,
    };
  }

  if (p.mode === 'piercing') {
    const rb = sc.rb * k;
    const rp = sc.rp * k;
    const depth = (p.h0 - hWork) * k;
    // the nose of the punch is chamfered: it displaces a little less than a cylinder
    const nose = Math.min(PIERCE_NOSE(rp), depth);
    const displaced = (depth - nose) * rp * rp + (nose * (rp * rp + rp * (rp - nose) + (rp - nose) ** 2)) / 3;
    const rise = displaced / Math.max(1e-9, rb * rb - rp * rp);
    const yRim = yAnvil - p.h0 * k - rise;
    const yCav = yAnvil - hPx;
    const half = [
      { x: cx, y: yAnvil },
      { x: cx + rb, y: yAnvil },
      { x: cx + rb, y: yRim },
      { x: cx + rp, y: yRim },
      { x: cx + rp, y: yCav - nose },
      { x: cx + rp - nose, y: yCav },
      { x: cx, y: yCav },
    ];
    const outline = [...half.slice(1, 6), ...half.slice(1, 6).map((q) => ({ x: 2 * cx - q.x, y: q.y })).reverse()];
    const riseMax = ((p.h0 - p.hf) * k * rp * rp) / Math.max(1e-9, rb * rb - rp * rp);
    const wallTop = yAnvil - p.h0 * k - riseMax - 10;
    // the slide stays above the die at the end of the stroke
    const punchLen = yAnvil - p.hf * k - wallTop + 14;
    if (inContact) gaps.punch = 0;
    return {
      part: [{ outline, probe: { pts: half, kind: 'revolve' } }],
      upperDie: [rect(cx - rp + 0.5, yCav - lift - punchLen, cx + rp - 0.5, yCav - lift)],
      lowerDie: [
        [
          { x: cx - rb - 28, y: wallTop },
          { x: cx - rb, y: wallTop },
          { x: cx - rb, y: yAnvil },
          { x: cx + rb, y: yAnvil },
          { x: cx + rb, y: wallTop },
          { x: cx + rb + 28, y: wallTop },
          { x: cx + rb + 28, y: yAnvil + 22 },
          { x: cx - rb - 28, y: yAnvil + 22 },
        ],
      ],
      toolTop: yCav - lift - punchLen,
      contact: { y: yCav, half: rp },
      gaps,
    };
  }

  if (p.mode === 'flashless') {
    const rc = sc.rc * k;
    const rHom = sc.r0 * k * Math.sqrt(p.h0 / hWork);
    const part = barrel(Math.min(rHom, rc), hPx, 0.12 * rHom * s, 'axisym', yTop, rc);
    const wallTop = yAnvil - p.h0 * k - 10;
    const punchLen = yAnvil - p.hf * k - wallTop + 14;
    if (inContact) gaps.punch = 0;
    return {
      part: [part],
      upperDie: [rect(cx - rc + 0.5, yTop - lift - punchLen, cx + rc - 0.5, yTop - lift)],
      lowerDie: [
        [
          { x: cx - rc - 36, y: wallTop },
          { x: cx - rc, y: wallTop },
          { x: cx - rc, y: yAnvil },
          { x: cx + rc, y: yAnvil },
          { x: cx + rc, y: wallTop },
          { x: cx + rc + 36, y: wallTop },
          { x: cx + rc + 36, y: yAnvil + 24 },
          { x: cx - rc - 36, y: yAnvil + 24 },
        ],
      ],
      toolTop: yTop - lift - punchLen,
      contact: { y: yTop, half: rc },
      gaps,
    };
  }

  // impression die: calculated flow; the lower die rests, the parting plane sinks with half the height
  const im = sc.im as Impression;
  const m = impressionState(im, hWork);
  const yMid = yAnvil - hPx / 2;
  const at = (q: Pt, sx = 1, sy = 1): Pt => ({ x: cx + sx * q.x * k, y: yMid - sy * q.y * k });
  // right half from the lower face over the side to the upper face
  const upper = m.surface.map((q) => at(q));
  const lower = m.surface.map((q) => at(q, 1, -1)).reverse();
  const side = [...lower, ...upper.slice(1)];
  const half = side.map((q) => ({ x: Math.max(cx, q.x), y: q.y }));
  const outline = [...side, ...side.map((q) => ({ x: 2 * cx - q.x, y: q.y })).reverse()];
  const hub = (p.hf / 2) * k;
  const die = dieHalf(im, 22 / k);
  const whole = [...die.map((q) => P2(q.x * k, q.y * k)), ...die.slice(1, -1).reverse().map((q) => P2(-q.x * k, q.y * k))];
  const front = frontRadius(m);
  if (inContact) gaps.upperDie = 0;
  return {
    part: [{ outline, probe: { pts: half, kind: 'revolve' } }],
    grid: m.grid.flatMap((l) => [1, -1].flatMap((sx) => (Math.abs(l[0].y) < 1e-6 && Math.abs(l[l.length - 1].y) < 1e-6 ? [1] : [1, -1]).map((sy) => l.map((q) => at(q, sx, sy))))),
    upperDie: [whole.map((q) => ({ x: cx + q.x, y: yTop - lift + hub - q.y }))],
    lowerDie: [whole.map((q) => ({ x: cx + q.x, y: yAnvil - hub + q.y }))],
    toolTop: yTop - lift - 22,
    contact: { y: yTop, half: Math.max(...m.surface.filter((q) => q.y > hWork / 2 - 1e-6).map((q) => q.x)) * k },
    gaps,
    flashRadiusMm: front > im.rRim ? front : undefined,
  };
}

export function forgingProbe(p: ForgingParams, f: ForgingFrame, phase: string): FrameProbe {
  return {
    phase,
    material: f.part.map((s) => (s.probe.kind === 'plane' ? { pts: s.probe.pts, kind: 'plane' as const } : { pts: s.probe.pts, kind: 'revolve' as const, axisX: cx })),
    gaps: f.gaps,
    rigid: p.mode === 'flashless' || p.mode === 'closed' ? { lowerDieTop: Math.min(...f.lowerDie[0].map((q) => q.y)) } : undefined,
  };
}
